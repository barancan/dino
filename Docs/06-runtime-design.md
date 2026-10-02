# dino runtime — approved design

*Approved 2026-09-30. This is the specification the milestones build against. It
supersedes `04-implementation-spec.md` for everything below; that document is kept as the
record of the earlier, over-scoped plan. `DinoConfig`, `ComposeFrame` and `AnyTool` freeze at
M3 — not before (ADR 0008).*

See [ADR 0009](decisions/0009-a-runtime-not-an-app.md) for what dino is and the decisions
this design revises.

---

## The developer's first 30 lines

Two config files, one route, one provider. No dino source read.

```ts
// dino.intents.ts — SHARED (client + server), pure data, no secrets
import { defineIntents } from "@dino/core";
export const intents = defineIntents({
  FIND:    "Find whether a specific item or recipe exists, by name or narrow filter.",
  PLAN:    "Decide what to cook from what is on hand; combine pantry and recipes.",
  RESTOCK: "Track what is running low or expiring and what to buy.",
});

// dino.config.ts — SERVER ONLY
import { createDino, defineTool } from "@dino/core/server";
export const dino = createDino({
  intents,
  catalog: catalogMeta,                                  // X.meta.ts aggregate — no React
  models: {
    classifier: { provider: "typesafe",  apiKey: process.env.TYPESAFE_API_KEY!,  model: "jev-1.13.0" },
    composer:   { provider: "anthropic", apiKey: process.env.ANTHROPIC_API_KEY!, model: "claude-opus-5" },
  },
  tools: [
    defineTool({ name: "search_pantry", kind: "fetch",  scopes: ["pantry"], description: "...", input: z.object({...}), run: async (i) => ({ records: pantry.search(i) }) }),
    defineTool({ name: "adjust_stock",  kind: "action", scopes: ["pantry"], description: "...", input: z.object({...}), summarize: (i) => `...`, run: async (i) => pantry.adjust(i) }),
  ],
  principles: {
    voice: "A quiet kitchen assistant. Lead with what is expiring. Never show more than one table at once.",
    escalation: { takeoverMinConfidence: 0.75, offerMinConfidence: 0.5 },
    density: "comfortable",
    layout: { regions: { main: { kind: "stack" }, status: { kind: "grid", columns: 3, allow: ["MetricTile"] }, aside: { kind: "stack" } } },
  },
  coldStart: async () => pantryColdStart(await pantry.expiring(7)),   // deterministic, no model
});
export type AppDino = typeof dino;

// app/api/dino/[...path]/route.ts
export const { GET, POST } = dino.handlers.next();

// Workspace.tsx  ("use client")
const client = createDinoClient({ endpoint: "/api/dino", intents, catalog });   // catalog WITH render; no keys
<DinoProvider client={client} initialState={initial}><DinoSurface /><DinoComposer /></DinoProvider>
```

`createDino` validates eagerly — unknown model id, duplicate tool name, a catalog `modes`
entry naming an intent not in `intents`, a `slot` outside `layout.regions` — and **throws
at boot, not at first request.**

## The instance

```ts
interface Dino<I extends string> {
  resolve(event, state, recent): Promise<ResolveOutcome<I>>;
  compose(input): AsyncIterable<ComposeFrame<I>>;
  turn(event, state, recent): AsyncIterable<TurnFrame<I>>;      // resolve → gate → tool loop → compose, one stream; what DinoProvider calls
  coldStart(): Promise<SurfaceState<I> | null>;
  proposals: { approve(id), reject(id), get(id) };
  handlers: { fetch(req: Request): Promise<Response>; next(): { GET, POST } };   // WHATWG; framework adapters are thin wrappers
  intents; schemas; validator; health();
}
```

`@dino/react`: `createDinoClient`, `<DinoProvider>` (the runtime loop with zero markup),
`<DinoSurface>` (the renderer, with declared regions), `<DinoComposer>` (default input +
rail + offered-view + proposal cards — optional), `useDino()`, `useDinoIntent()`.

## Generics: capture `I` once, infer everywhere, default to `string`

Three options were evaluated. **Declaration merging** rejected — one global interface per
process breaks the moment `@dino/eval` instantiates a second `Dino`. **`string` everywhere**
rejected as the public surface — it throws away the one thing a closed taxonomy gives a
developer: the compiler saying they forgot to handle `RESTOCK`.

`defineIntents({...})` returns `IntentSet<I>` carrying `names`, `criteria` (this *is* the
old `MODE_CRITERIA`, now data) and a `z.enum` built once. `I` threads through
`SurfaceState`, `SurfacePatch`, `ComponentMeta.modes`, `IntentResult`, `ComposeInput`,
`ComposeFrame`, `TurnFrame`, `Dino`, `DinoClient`. *(M1 finding: `TurnFrame` lives at the
isomorphic root, not under `./server` — it is produced server-side but the browser client
parses it off the NDJSON stream.)* It does *not* touch `ManipulationSpec`,
`RenderContext`, the freeze queue, `SourceRef`, tools or proposals. Every contract
defaults `I = string` so core internals compile with no parameter. Zod schemas are
factories over the intent enum (`surfaceStateSchemaFor(intents.schema)`) with an
any-string default.

The developer's exhaustive switch: `type Intent = AppDino["intents"]["names"][number]`,
then `switch (intent) { ...; default: { const never: never = intent } }` — a fourth intent
is a compile error. *(Pinned by test in M0.)*

## `ConnectionId` split

`MODEL_PROVIDERS = ["anthropic", "openai", "typesafe"]` — library-known, extensible via
`registerModelProvider(spec)`, typed `ModelProviderId | (string & {})` so known ids
autocomplete. **Data sources cease to exist as a dino concept**: they were tools all along.
`SourceRef.sourceId` defaults to the tool name. Canonical data path:
`/records/<sourceId>/<id>`.

Keys: `@dino/core/server`'s `exports` carries `"browser": null`, so a client import fails at
**bundle time**. `DinoClient` config is `{ endpoint, intents, catalog, fetch? }` — there is
no field a key could go in. Tool `run` closures never cross the wire.

## The tools inversion

`ComposeInput.records` is replaced by a **bounded tool loop** over `@anthropic-ai/sdk`'s
`messages.stream()` — a manual loop rather than the tool runner, because we need a custom
NDJSON transport and per-delta `input_json_delta` consumption for skeleton preview.

```
LIMITS = { maxIterations: 4, maxToolCallsPerIteration: 6, maxToolErrors: 2, maxTokens: 16_000, totalDeadlineMs: 20_000 }
```

- **Fetch tools** run in the loop; results accumulate as `DataRecord[]`; all parallel
  `tool_use` results go back in **one** user message.
- **Action tools' `run` is never wired to the model.** A `tool_use` of an action tool
  creates an `ActionProposal` in a server-side store, returns
  `"Proposed as <id>. Awaiting user approval; do not assume it happened."`, and streams a
  `proposal` frame. **The only caller of `ActionTool.run` is `dino.proposals.approve(id)`**,
  reached only via `POST /proposals/:id/approve`. Structural, not prompt discipline.
- **Termination is structural:** on the last iteration only the emit tool is offered, so
  the model *cannot* call anything else — the same trick that makes rung one unable to
  return patches.
- **Tool error is a value**: `is_error: true`, counted, surfaced as a `tool_error` frame.
  Two errors end the turn as a typed failure. No retry, no synthesized empty data.
- **Citations stay closed** against the records fetched *in this loop*.
- `tool_choice: auto` always (forced returns 400 on `claude-fable-5-1`); `strict: true`;
  thinking resolved per model from the allowlist; `eager_input_streaming` on emit tools
  only, with client-side validation. **Never the server-side `fallbacks` parameter.**
- `stop_reason: "refusal"` and `"max_tokens"` become `ComposeFrame` failure reasons.
- `z.toJSONSchema` on `.min(1)` / `.nonnegative()` emits `minItems` / `minimum`, which
  strict tools reject. `toStrictJsonSchema()` strips them; the reducer already validates
  those constraints.

**Scope pre-selection:** resolver scope candidates = union of `tool.scopes` ∪ provenance
scopes ∪ `NO_SCOPE`. A confident scope narrows the fetch-tool list; a hesitant one narrows
nothing. Confidence can only suppress, never promote.

**`ComposeFrame`, as frozen at M3** (the sketch that stood here before the freeze was approximate):

```ts
type ComposeFrame<I extends string = string> =
  | { kind: "tool_call";   name: string; input: unknown }
  | { kind: "tool_result"; name: string; recordCount: number }
  | { kind: "tool_error";  name: string; error: string }
  | { kind: "skeleton";    patches: SurfacePatch<I>[] }            // preview, never committed
  | { kind: "proposal";    proposal: ActionProposal }
  | { kind: "prose";       blocks: ProseBlock[]; proposals: ActionProposal[] }
  | { kind: "patches";     patches: SurfacePatch<I>[] }
  | { kind: "failure";     reason: ComposeFailureReason; detail: string };
```

A change to this, to `DinoConfig` or to `AnyTool` now needs an ADR.

**One narrow exception to "the server remembers nothing" (M3).** `createDino` closes over an
in-memory `ProposalStore` — one `Map<id, ActionProposal>` per instance — so a later `approve`
can be linked to the proposal a prior turn created. No persistence, no session concept; a
persistent store would change `proposals.ts`'s internals, not the public shape. Recorded as
an addendum to `07-m1-boundary.md` rather than patched in silently.

## Fixing the four smells

| Smell | Fix |
|---|---|
| `NOT_COMPOSABLE` name blocklist | `ComponentMeta.composable?: boolean` (default `true`). Declared by the author next to the schema. *(In contracts since M0.)* |
| Six-line hardcoded slot layout | **Declared regions** in `principles.layout`, enforced at three points: the prompt lists regions with descriptions; the validator rejects a `slot` outside them or a type outside `allow`; the renderer keys a default on `kind` and takes per-region overrides. |
| Token names compiled as Tailwind literals into ~30 files | **M1:** ship `@dino/react/theme.css` + two documented lines for Tailwind hosts. **M4:** rewrite the starter kit to plain `.dino-*` CSS over `var(--dino-*)`. **Non-negotiable from M1:** `DinoSurface`, `DinoComposer`, `DegradedState` use plain CSS so the core binding renders in a host with no Tailwind at all. |
| Four rungs implemented as 2.5 | **Three:** `text` (prose in the rail, carrying `proposals[]` as approval chips), `card` (composer may only `addComponent`/`updateProps`/`updateData` into a `cardTarget` region), `takeover` (full vocabulary). *(In contracts since M0.)* |

*(M2 findings on regions.)* **`root` is purely structural** — `DinoSurface` never renders its own body, only walks `root.children`, each grouped by its `slot`; with multiple top-level placements one visible root stops making sense. **`ComponentMeta.slot?: string`** declares a type's *default* region, which is what makes "a catalog slot naming an undeclared region throws at boot" literal. Neither is a frozen contract; both are the conventions M3+ build on.

## Package layout

```
dino/                          pnpm workspace
├── packages/core/             @dino/core       "." isomorphic; "./server" — "browser": null
├── packages/react/            @dino/react      DinoProvider, DinoSurface, DinoComposer, hooks, ComponentSpec; /primitives, /theme.css
├── packages/eval/             @dino/eval       (M5)
├── examples/pantry/           Next.js, local JSON
└── Docs/
```

## What moves from `feature/poc-implementation`

**Verbatim:** `resolver/{projection,jev-client,errors,log,thresholds}.ts`;
`composer/{patchSchema,proseSchema,incrementalPatches,validator,thinking,tierOne}.ts`;
`shell/{interactionFreeze,manipulate,confidenceGate,ndjson}.ts` → **core root** (pure TS);
`ui/{componentMeta,catalogMeta,catalog}.ts` → core/catalog + react; `ui/lib/*`,
`dataviz/palette.ts` → react/lib; starter primitives `Prose, MetricTile, RecordList,
DeltaList, Timeline, AttributeMatrix, CohortSplit, ProposalCard` → `react/primitives`
(`modes: string[]` — a kit can't know the developer's intents; they wrap).

**Rewritten, with the replacement:** `resolver/questions.ts` (`MODE_CRITERIA` →
`intents.criteria`; 3-rung criteria); `resolver/answers.ts` (schemas from `intents`);
`resolver/scope.ts` (candidates from `tools[].scopes`); `composer/prompt.ts`
(`buildSystemPrompt(catalog, principles, intent, tools, regions)`; seven hard rules stay
non-overridable); `composer/anthropicComposer.ts` (the bounded SDK loop);
`shell/Shell.tsx` (loop → `DinoProvider`, markup → `DinoComposer`, poll →
`useDino().pushExternal()`); `shell/SurfaceRenderer.tsx` (declared regions).

**Deleted:** `contracts/credentials.ts`, the PM types in `pack.ts`, `composer/sse.ts`, the
attention/onboarding shell files, `ui/settings/*`, `connections/**` (except `redact.ts` and
provider `test()`), `packs/**`, `settings/**`, `app/**`, `evals/corpus/*`.

**Deferred, seam kept:** OpenAI composer, Tier 3 synthesis, export, pinning, runtime
credential store, non-Next adapters, non-React bindings.

## The example: `examples/pantry`

A kitchen pantry — domestic, no issues or people, no external API.

- **Data:** `pantry.json` (~40 items), `recipes.json` (~12); a tiny `store.ts` reads and
  writes them. Only model keys in env.
- **Intents:** `FIND`, `PLAN`, `RESTOCK`.
- **Fetch tools:** `search_pantry`, `search_recipes` (`scopes: ["recipes"]`), `expiring_items`.
- **Action tools:** `adjust_stock` (reversible), `add_to_shopping_list`.
- **Components:** `PantryTable` (starter `RecordList`), `StockTile` (starter `MetricTile`),
  **`RecipeCard` written in the example** — `useIngredient` has a `fastPath`; `cook`
  deliberately does not.
- **Proves:** deterministic cold start; `PLAN` *extends* the `RESTOCK` surface; `cook` →
  proposals → approve → JSON write → `pushExternal`.

## Milestones

| | Scope | Done when |
|---|---|---|
| **M0** ✓ | pnpm workspace; generic contracts; surface verbatim | typecheck 0; property tests green |
| **M1** ✓ | *(see row below)* | 203 tests; boots; browser guard fails a client import at bundle time; Level 3 pending real keys |
| **M2** ✓ | *(see row below)* | 222 tests; `/` renders the cold-start surface with **no keys** and zero transport calls; `card` ops absent from the schema by construction; `DinoConfig` snapshotted by type test |
| **Live gate check** ✓ | *(2026-10-01, real Jev, fourteen held-out utterances)* | String criteria: 14/14 mode but confidence mean 0.78, PLAN/FIND confusable, rung `text` ×13. Structured criteria per the vendor's docs (`what` / `not_for` / `examples`, exact-condition rung question): 14/14, mean **0.96**, PLAN/FIND runner-up 0.00, rung `text` ×7 / `card` ×5 / `takeover` ×2 — every `text` a one-fact lookup, every `card` a list. **The gate design stands.** p50 288ms. |
| **M3** ✓ | *(see row below)* | 243 tests; `run` unreachable from a `tool_use` — proven structurally (one `.run(` in the loop, after the action branch's `continue`; one in `approve()`) and by spy; unknown proposal ids → typed 404; **`DinoConfig`, `ComposeFrame`, `AnyTool` FROZEN** — see [`08-actions-and-freeze.md`](08-actions-and-freeze.md) |
| **M4** ✓ | *(see row below)* | 272 tests; rule block assembled **last**, hostile `voice` strings inert for every rung; `composable: false` excluded from listings and rejected like an unknown type; starter primitives on plain `.dino-*` CSS — 0 Tailwind tokens in the served page; browser guard is a runnable check with zero residue; **zero contract changes**. `@dino/react/styles.css` exported so a host can re-theme by defining its own `--dino-*` variables. |
| **M5** ✓ | *(see row below)* | 329 tests; `@dino/eval` filled in (episode, latency, grounding, tiering, degradation, curve); 228-item labeled corpus **held out** from every intent/escalation example — disjointness checked by test and by an independent string intersection (0 overlaps); **the real curve** (`examples/pantry/evals/report.md`, 2026-10-01, `jev-1.13.0`, n=228): mode accuracy **93.5%** in the ≥0.90 bucket (214 of 228 items land there), 91.1% at confidence ≥0.65 (n=192) vs 25.0% below (n=36) → `takeoverMinConfidence` **0.75→0.65**, evidenced in `confidenceGate.ts`; latency p50 279ms / p95 383ms (inside the revised <400ms budget); README developer section compile-verified by test; **zero contract changes**; `pnpm pack:dry` clean — three `0.1.0` tarballs with `dist/**/*.d.ts`; `pnpm check:tarball` (2026-10-02) installs those tarballs into a standalone copy of the pantry outside the workspace and passes typecheck, the offline suite, `next build` with a stranger's config and the browser guard against `dist/` — plus, run once by hand, the live Jev test through the tarball's own SDK dependency (14/14, mean 0.96) and a served `/` carrying the full SSR cold-start surface. **Not published** — that is the user's call. |
| **M1** | `defineIntents`, `createDino` (3 intents, one fetch tool), resolver from config, composer loop (fetch only), `handlers.next()`, `createDinoClient`, `DinoProvider` + `DinoSurface` + minimal `DinoComposer`, starter `RecordList` + `Prose`, `theme.css`. No actions, no cold start, one region. | `pnpm dev` in `examples/pantry`; *"do we have paprika"* → a table; *"only things expiring this week"* → it **updates**, not rebuilds. **Merge `lib/runtime` → `main` here.** |
| **M2** | `coldStart`; `PLAN` drilling from an expiring item; 3-rung gate from `principles.escalation`; `card` restriction; declared regions | accumulation across a change of intent, by integration test |
| **M3** | `ActionTool`, `ProposalStore`, proposal frames, approve/reject, `ProposalCard`, `RecipeCard.cook` → `adjust_stock` → write → `pushExternal` | **freeze `DinoConfig`, `ComposeFrame`, `AnyTool`** |
| **M4** | prose principles + non-overridable rule block; `composable` enforced; `styles.css` off Tailwind; browser-guard build test | renders in a host with no Tailwind |
| **M5** | `@dino/eval` over a real `Dino` with fake transport; pantry corpus; confidence curve with real Jev; README = the 30 lines; `0.1.0` | first real data on whether Jev separates a small taxonomy |

## Verification

- **M1:** the done-when, run by hand and recorded as an integration test — `FIND` then a
  narrowing follow-up, asserting the second turn emits `updateData` and no
  `removeComponent` on unrelated components.
- **Tools inversion:** no code path from a `tool_use` block reaches `ActionTool.run`; an
  action `tool_use` produces a proposal and the JSON file is unchanged until approve.
- **Strict schema hygiene:** every emitted tool schema round-trips through a strict-mode
  validator; `minItems`/`minimum` absent.
- **Browser guard:** importing `@dino/core/server` from a client module fails at bundle time.
- **Generics:** `useDinoIntent()` in the example is `IntentResult<"FIND"|"PLAN"|"RESTOCK">`;
  an unhandled fourth intent fails typecheck on the switch.
- **No-Tailwind host:** `DinoSurface` renders in a test with no Tailwind.
- **Failures are values:** `refusal`, `max_tokens`, tool error ×3, `not_configured` each
  produce a typed frame — never a throw, never a substituted provider.
- **Throughout:** stage explicitly. Never `git add -A`.
