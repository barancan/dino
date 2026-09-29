# dino — Implementation Spec (POC)

**Audience:** implementation agents working in parallel, and the engineer reviewing them.
**Prerequisite reading:** [`00-concept.md`](00-concept.md) and
[`01-architecture.md`](01-architecture.md). Do not start a package without them.

---

## Agent protocol

These rules exist because parallel builds fail on merge collisions and drifting
interfaces, not on hard problems.

1. **You own a path set. You write nothing outside it.** If you need a change in someone
   else's path, stop and raise it — do not reach across.
2. **`src/contracts/` is frozen after Wave 0.** Compile against it. If a contract is
   genuinely wrong, stop and raise it; a contract change invalidates other agents' work
   in flight.
3. **Zod is the single schema source.** Derive TypeScript types with `z.infer`. Never
   hand-maintain a parallel JSON Schema — the predecessor POC carries two mirrors that
   drift.
4. **Work against fixtures, not against other packages.** Every package ships its own
   fixtures so it can be built and tested before its dependencies are complete.
5. **Tests ship with the package, not after it.** A package with no tests is not done.
6. **No `any`. No `@ts-expect-error` without a comment naming the reason.** TS strict is
   on.
7. **Do not add dependencies** beyond those listed for your package without raising it.
8. **One branch per package**, named `wave<N>/<letter>-<name>` (e.g. `wave1/a-surface`).
   Commit early, commit often, never force-push a shared branch.
9. **If you finish early, do not expand scope.** Improve tests or write docs for what you
   built.

## Dependency graph

```
  Wave 0 ── contracts (blocking)
     │
     ├── A surface engine ─────┐
     ├── B data adapters ──┐   │
     ├── C primitives ─────┼───┼──┐
     └── D intent resolver ┘   │  │
                    │          │  │
  Wave 2            ├──────────┴──┴── E composer
                    ├───────────────── F app shell + ambient
                    └───────────────── G eval harness
                                          │
  Wave 3                                  ├── H actions + approval
                                          └── I synthesis + promotion  (needs H)
```

**Critical path:** `contracts → A → E/F`. B, C, D and G parallelize off it.

## Repo layout

```
dino/
├── app/                          # Next.js App Router
│   ├── api/resolve/route.ts      # D
│   ├── api/compose/route.ts      # E
│   ├── api/packs/[pack]/route.ts # B
│   ├── spec/page.tsx             # C — component spec page
│   ├── layout.tsx  page.tsx      # F
├── src/
│   ├── contracts/                # Wave 0 — FROZEN
│   ├── surface/                  # A
│   ├── packs/{linear,docs}/      # B
│   ├── ui/                       # C
│   ├── resolver/                 # D
│   ├── composer/                 # E
│   ├── shell/                    # F
│   ├── actions/                  # H
│   └── synthesis/                # I
├── evals/                        # G
└── Docs/
```

## Environment

```bash
ANTHROPIC_API_KEY=       # composer
TYPESAFE_API_KEY=        # resolver — server-side only, never NEXT_PUBLIC_*
JEV_MODEL=jev-1.13.0     # pinned; never jev-latest
LINEAR_API_KEY=          # pack B
DOCS_ROOT=               # absolute path to the markdown corpus
DOCS_ALLOWLIST=          # comma-separated subfolders — REQUIRED, no default
```

> **Security.** `TYPESAFE_API_KEY` and `ANTHROPIC_API_KEY` are server-only. The Typesafe
> JS SDK exposes a flag literally named `dangerouslyAllowBrowser`; it stays false.
> `DOCS_ALLOWLIST` has **no default and no fallback to the corpus root** — the target
> vault contains personal material. An empty allowlist indexes nothing.

---

# Wave 0 — Contracts (blocking, one agent)

**Owns:** `src/contracts/**`, `package.json`, `tsconfig.json`, `vitest.config.ts`
**Deps:** `zod`
**Produces:** everything below. Nothing else starts until this merges.

Scaffold Next.js 16 / React 19 / TS strict / Tailwind v4 / Vitest, then write the
contracts. **Zod schemas with inferred types, zero implementation logic.**

### `src/contracts/surface.ts`

```ts
export const MODES = ["LOCATE","MONITOR","INVESTIGATE","COMPARE","SYNTHESIZE","DRAFT"] as const;
export const RUNGS = ["text","inline","card","takeover"] as const;
export const CONTINUITY = ["extend","replace","beside"] as const;

export type Mode = (typeof MODES)[number];
export type Rung = (typeof RUNGS)[number];
export type Continuity = (typeof CONTINUITY)[number];

export type ComponentId = string;
export type DataPath = string;                    // "/cohorts/churned/count"

export interface SourceRef {
  packId: string;
  recordId: string;
  label: string;
  href?: string;
}

export interface SurfaceComponent {
  id: ComponentId;
  type: string;                                   // catalog key
  props: Record<string, unknown>;
  children?: ComponentId[];                       // ID refs — never nesting
  slot?: string;
  provisional?: boolean;                          // Tier 3, awaiting promotion
}

export interface SurfaceState {
  id: string;
  mode: Mode;
  root: ComponentId;
  components: Record<ComponentId, SurfaceComponent>;
  data: Record<string, unknown>;
  provenance: Record<DataPath, SourceRef[]>;
  revision: number;
}

export type SurfacePatch =
  | { op: "addComponent"; id: ComponentId; component: SurfaceComponent;
      parent?: ComponentId; index?: number }
  | { op: "updateProps"; id: ComponentId; props: Record<string, unknown> }
  | { op: "removeComponent"; id: ComponentId }
  | { op: "moveComponent"; id: ComponentId; parent: ComponentId; index: number }
  | { op: "updateData"; path: DataPath; value: unknown }
  | { op: "setMode"; mode: Mode };
```

### `src/contracts/intent.ts`

```ts
export type InputEvent =
  | { kind: "utterance"; text: string; at: string }
  | { kind: "manipulation"; componentId: ComponentId; action: string;
      payload: Record<string, unknown>; at: string }
  | { kind: "ambient"; trigger: "cold-start" | "data-change"; at: string };

export interface Classification<T extends string> {
  choice: T;
  probabilities: Record<string, number>;          // sums to 1
  confidence: number;                             // calibrated
}

export interface IntentResult {
  mode: Classification<Mode>;
  rung: Classification<Rung>;
  continuity: Classification<Continuity>;
  scope: Classification<string>;
  slots: Record<string, string | null>;
  latencyMs: number;
  modelVersion: string;
}

/** Returned when Jev fails. Degradation is explicit and visible — never a silent
 *  fallback to another model. See ADR 0002. */
export interface IntentFailure {
  failed: true;
  reason: "rate_limited" | "timeout" | "invalid_response" | "network";
  latencyMs: number;
  detail?: string;
}

export type ResolveOutcome = IntentResult | IntentFailure;

/** Compact projection sent as Jev `state`. NEVER a transcript dump — see
 *  01-architecture.md, "State projection". */
export interface StateProjection {
  event: string;                 // utterance, or the manipulation rendered as a sentence
  surfaceMode: Mode | null;
  componentTypes: string[];      // types present, deduped
  activeScope: string | null;
  recentIntents: Mode[];         // labels only, max 3
}
```

### `src/contracts/component.ts`

```ts
export type ComponentTier = 1 | 2 | 3;

export interface ManipulationSpec {
  action: string;                                  // "filter" | "expand" | "sort" | ...
  payloadSchema: z.ZodTypeAny;
  /** Renders the manipulation as a sentence — this is literally how
   *  "manipulation is prompting" is implemented. */
  describe: (payload: unknown, ctx: { state: SurfaceState }) => string;
  /** If this returns patches, they are applied directly and the resolver is never
   *  called. This is the <50ms path and the reason most events never reach a model. */
  fastPath?: (payload: unknown, state: SurfaceState) => SurfacePatch[] | null;
}

export interface ComponentSpec {
  type: string;                                    // unique catalog key
  tier: ComponentTier;
  /** Written for the model, not for humans. Must separate this component from its
   *  neighbours — Jev selects over these. */
  description: string;
  modes: Mode[];                                   // which modes may use it
  propsSchema: z.ZodTypeAny;
  manipulations?: ManipulationSpec[];
  render: (props: unknown) => ReactNode;
}

export interface ComponentCatalog {
  list(): ComponentSpec[];
  get(type: string): ComponentSpec | undefined;
  forMode(mode: Mode): ComponentSpec[];
}
```

### `src/contracts/pack.ts`

```ts
export interface DataRecord {
  id: string;
  packId: string;
  kind: string;                                    // "issue" | "project" | "document"
  title: string;
  updatedAt: string;
  fields: Record<string, unknown>;
  source: SourceRef;
}

export interface DataAdapter {
  id: string;
  kinds: string[];
  fetch(query: DataQuery): Promise<DataRecord[]>;
  get(id: string): Promise<DataRecord | null>;
}

export interface DataQuery {
  kind?: string;
  text?: string;
  since?: string;
  limit?: number;
  filters?: Record<string, unknown>;
}

export interface ModeBinding { mode: Mode; componentTypes: string[] }

export interface CapabilityPack {
  id: string;
  adapters: DataAdapter[];
  catalog: ComponentCatalog;
  modes: ModeBinding[];
  actions: ActionSpec[];
  core?: unknown;        // deterministic; imports no React, no SDK, no storage client
}
```

### `src/contracts/action.ts`

```ts
export interface ActionSpec {
  id: string;
  packId: string;
  description: string;
  paramsSchema: z.ZodTypeAny;
  /** Human-readable summary of exactly what will happen. Shown at the approval gate. */
  summarize: (params: unknown) => string;
  execute: (params: unknown) => Promise<ActionResult>;
}

export interface ActionProposal {
  id: string;
  actionId: string;
  params: unknown;
  summary: string;
  status: "proposed" | "approved" | "rejected" | "executed" | "failed";
  proposedAt: string;
}

export interface ActionResult { ok: boolean; detail: string; recordId?: string }
```

**Done when:** `npm run build` and `npm run typecheck` pass on a scaffold that imports
every contract; every type has a Zod schema and an inferred type; `src/contracts/index.ts`
re-exports everything; a `Docs/decisions/` entry is added if any contract deviates from
this spec.

---

# Wave 1 — four agents in parallel

## Agent A · Surface engine

**Owns:** `src/surface/**` · **Deps:** `zod`, `vitest` · **No React. No network.**

This is the riskiest piece in the system and it is deliberately provable with zero AI in
the loop. Build it like a data structure library.

**Requirements**

1. `applyPatch(state, patch) → { state, inverse }` — pure, returns the new state and the
   inverse patch.
2. `applyBatch(state, patches[]) → { state, inverse[] }` — **atomic.** If any patch fails
   validation, none apply.
3. `updateData` **may never restructure the component graph.** Enforce it; test it.
4. Reject any patch referencing an unknown `ComponentId`. Never coerce.
5. Validate props against the catalog schema before application (catalog injected, so
   this package does not depend on C).
6. `undo(state)` / `redo(state)` over an inverse stack.
7. Provenance is maintained alongside `data` — writing a value without a `SourceRef` is
   allowed but flagged, and the flag is queryable.
8. Serialize/deserialize `SurfaceState` losslessly to JSON.

**Tests — this package carries the highest bar in the repo**

- Unit tests per patch op, including every rejection path.
- **Property test:** for any generated patch sequence, applying it then applying the
  inverses in reverse returns the original state exactly. This is the core guarantee.
- **Property test:** no sequence of `updateData` patches ever changes `components`.
- Round-trip serialization property test.
- Batch atomicity: a batch with one invalid member leaves state byte-identical.

**Done when:** ≥95% line coverage on the reducer, all property tests green over ≥1000
generated cases, and a `README.md` in the package documenting the patch semantics.

## Agent B · Data adapters

**Owns:** `src/packs/linear/**`, `src/packs/docs/**`, `app/api/packs/**`
**Deps:** Linear SDK or `graphql-request`, `gray-matter`, `zod` · **No UI.**

**Linear adapter** — real API, no mocks. Kinds: `issue`, `project`, `cycle`, `comment`.
Map to `DataRecord` with a populated `source` carrying the real Linear URL. Support
`DataQuery` by kind, text, `since`, and filters (team, project, state, assignee, label).
Include status-history where the API exposes it — `INVESTIGATE` depends on it. Handle
pagination and rate limits; surface failures rather than returning empty arrays.

**Docs adapter** — local markdown. Kinds: `document`.

- **Read `DOCS_ALLOWLIST` and index only those subfolders.** No default, no fallback to
  root, no "if empty, index everything". An empty allowlist indexes nothing. The target
  corpus contains personal material and a credentials file.
- Parse frontmatter with `gray-matter`; extract title, headings, and `[[wikilinks]]`.
- **Lexical retrieval, no vector DB** — BM25-style scoring over title, headings, body.
  ~200 documents does not warrant embeddings. Follow the predecessor POC's
  `src/domain/knowledge/retrieve.ts` shape.
- Every returned record carries a `SourceRef` with a resolvable file path.

**Tests:** Linear adapter against recorded fixtures (record once, commit the fixtures,
never hit the network in CI). Docs adapter against a fixture corpus in the repo, plus an
explicit test that **a folder outside the allowlist is never indexed** and that an empty
allowlist yields zero records.

**Done when:** both adapters satisfy `DataAdapter`, fixtures are committed, the
allowlist tests pass, and `Docs/packs.md` documents how to add a third pack.

## Agent C · Primitives and design tokens

**Owns:** `src/ui/**`, `app/spec/page.tsx`, Tailwind config
**Deps:** `zod`, `tailwindcss@4`, `clsx` · **Read [`03-design-tokens.md`](03-design-tokens.md) first.**

**Tokens.** One Tailwind v4 `@theme` block implementing every value in the design doc.
Both themes authored explicitly. `body` gets an explicit background. No component
hard-codes a hex.

> **Before building any chart, meter, stat tile or dashboard primitive, load the
> `dataviz` skill.** The data-visualization palette is explicitly *not yet designed* and
> must not be improvised — derive it properly, validated for contrast and colour-vision
> deficiency in both themes. The accent set in the design doc seeds the categorical
> scale; it is not itself a data palette.

**Primitives.** Build the Tier 1 catalog. Each is accessible by construction (semantic
elements, ARIA, keyboard nav, focus management), carries a Zod props schema, and exposes a
**deliberately wide prop surface** — variants, density, slots, column definitions,
groupings, empty states, sort and filter affordances. Widening props is how we avoid Tier
3; design for it.

Minimum catalog, mapped to modes:

| Component | Modes |
|---|---|
| `Prose` | all — rung-one answers |
| `RecordList` | LOCATE, MONITOR |
| `DeltaList` | MONITOR |
| `Timeline` | MONITOR, INVESTIGATE |
| `EvidencePanel` | INVESTIGATE, SYNTHESIZE |
| `AttributeMatrix` | COMPARE |
| `CohortSplit` | COMPARE, INVESTIGATE |
| `MetricTile` | MONITOR, INVESTIGATE |
| `SourceTrace` | INVESTIGATE, SYNTHESIZE |
| `DraftEditor` | DRAFT |
| `ProposalCard` | all — the approval affordance (H wires behaviour; C builds the shell) |

Each component declaring interactivity must also declare its `ManipulationSpec[]`,
including `describe` (renders the manipulation as a sentence) and, where the patch is
unambiguous, `fastPath` (applies patches directly, bypassing the resolver). **`fastPath`
coverage is what keeps the p95 under 50ms for direct manipulation — treat it as a
requirement, not an optimization.**

Write `description` fields **for the model, not for humans**: Jev selects over them, so
they must separate each component from its neighbours.

**Spec page** at `/spec`: every primitive, every variant, both themes, side by side on one
screen, rendered against fixtures. A token change must be visually diffable in one view.

**Tests:** a props-schema test per component; an axe accessibility assertion per
component; a keyboard-traversal test for every interactive one; a snapshot test of the
spec page.

**Done when:** the catalog satisfies `ComponentCatalog`, `/spec` renders in both themes
with no console errors, axe reports zero violations, and every interactive component has
at least one `fastPath` manipulation.

## Agent D · Intent resolver

**Owns:** `src/resolver/**`, `app/api/resolve/route.ts`
**Deps:** `@typesafe-ai/sdk` (zero runtime deps), `zod`
**Read [`ADR 0002`](decisions/0002-jev-direct.md) before starting.**

**Requirements**

1. **Server-side only.** `dangerouslyAllowBrowser` stays false. The route is the only
   path to Jev.
2. **Pin `JEV_MODEL`** (`jev-1.13.0`). Never `jev-latest` — aliases move and thresholds
   are per-version.
3. **One batched call, parallel questions:** `mode`, `rung`, `continuity`, `scope`, plus
   slot extraction. Do not serialize into multiple calls.
4. **`buildProjection(event, state) → StateProjection`** — the compact projection. Cap it
   hard: component types deduped, at most 3 recent intent labels, no transcript, no full
   surface dump. **Add a test asserting the serialized projection stays under a fixed
   byte budget.** Context rot is a documented Jev failure mode.
5. **No fallback.** On 429, timeout, or malformed response, return `IntentFailure`.
   Do not retry into another model. Do not silently substitute a default intent.
6. Record `latencyMs` and `modelVersion` on **every** call, success or failure, to a
   structured log the eval harness can read.
7. **Treat `state` text as adversarial.** The returned intent is a suggestion to our
   router, never an authorization. Add a test asserting that an injected instruction in
   the utterance cannot produce an action proposal — only a mode.
8. Expose thresholds as **configuration, not constants**, keyed by question. They are
   derived empirically by G and re-derived on every model bump.

**Tests:** unit tests against recorded Jev responses (record once, commit); projection
size budget test; every failure mode returns the correct `IntentFailure.reason`; the
injection test above. **No test may hit the live API in CI.**

**Done when:** `POST /api/resolve` returns `ResolveOutcome` for all three `InputEvent`
kinds, failures are typed and visible, and `Docs/resolver.md` documents the question map
and how to re-tune thresholds.

---

# Wave 2 — three agents

## Agent E · Surface composer

**Owns:** `src/composer/**`, `app/api/compose/route.ts` · **Depends on A, C**
**Deps:** `ai`, `@ai-sdk/anthropic`, `zod`

1. **Claude with strict tool use and structured outputs.** Tools emit `SurfacePatch[]`,
   never prose-describing-a-layout. Grammar-constrained decoding means schema-violating
   props are unemittable — do not add a retry loop for something that cannot happen; do
   add a Zod gate for what can.
2. **Tier 1 first, always.** Component selection is a **Jev `Choice` over the catalog**
   via D's resolver — retrieval before generation, without exception.
3. **Tier 2 next:** configure and compose existing primitives. The composer's job is
   arrangement and prop-filling, not invention.
4. **Tier 3 is out of scope for this package.** On a genuine miss, return a typed
   `SynthesisNeeded` result. Agent I consumes it later.
5. **Continuity is honoured.** `extend` emits patches against the existing surface;
   `replace` tears down and rebuilds; `beside` opens a second surface. **`extend` is the
   default and the common case** — a composer that regenerates on every turn has failed
   its primary requirement (ADR 0003).
6. **Stream the skeleton from partial arguments** (`input-streaming` tool-part state)
   before results exist. First skeleton under 1.5s.
7. Every rendered value carries provenance. A value with no `SourceRef` is a bug.

**Tests:** given a fixed `IntentResult` + `SurfaceState`, assert emitted patches;
**assert that `extend` never emits `removeComponent` for components unrelated to the
request**; schema-gate rejection tests; a latency test against a recorded stream.

**Done when:** `POST /api/compose` streams patches for all six modes against fixtures,
and a multi-turn fixture test shows turn five still carrying a constraint set in turn one.

## Agent F · App shell and ambient cold start

**Owns:** `app/layout.tsx`, `app/page.tsx`, `src/shell/**` · **Depends on A, C**
**Deps:** `ai` (`useChat`), `react`

1. **Two surfaces:** persistent canvas (primary) and transcript rail (secondary, warm
   temperature shift per the design doc). The rail is an instrument, not the container.
2. **Ambient cold start.** The app opens on a composed `MONITOR` surface — never a blank
   box, never an empty text field as the primary affordance. **Precompute on data change
   and cache**, so open is instant; do not generate on page load.
3. **Manipulation → intent.** Click handlers emit `InputEvent { kind: "manipulation" }`.
   If the component's `ManipulationSpec.fastPath` returns patches, **apply them directly
   and do not call the resolver.** Otherwise `describe()` it into a sentence and resolve.
   This is the single most important wiring in the package.
4. **Render the confidence gate:** high → take the canvas; medium → offer it, do not
   impose; low → stay on rung one in text; strong runner-up (>0.25) → render the
   alternate as a visible affordance.
5. **Degraded state is designed, not an error boundary.** `IntentFailure` produces a real,
   legible state that drops to rung one.
6. **Escape hatch on every screen**, one keystroke to raw text.
7. Motion per the design doc: word-by-word streaming, press/release asymmetry, progress
   inside the affordance that was touched.

**Tests:** fast-path manipulations never call `/api/resolve` (assert on the spy); each
confidence band renders its correct treatment; `IntentFailure` renders the degraded state;
keyboard-only traversal of the whole shell.

**Done when:** the app boots to a composed ambient surface, a click patches the canvas
without a network round trip, and the canvas visibly amends rather than rebuilds across
five turns.

## Agent G · Eval harness

**Owns:** `evals/**` · **Depends on A, B, D** · **Deps:** `vitest`, `playwright`

**Report episode completion, not turn pass rate. That distinction is the thesis.**

1. **Confidence-vs-accuracy curve.** Build a labeled corpus of 200–500 utterances and
   manipulation events drawn from the **real** Linear and docs data, label gold modes,
   run them through D, and **plot confidence against accuracy.** Output the curve, not a
   single number — the gate is the product. Recommend thresholds from it. Track the
   `INVESTIGATE`/`COMPARE` confusion pair specifically.
2. **Multi-turn episodes.** ~20 five-turn PM scenarios over the real corpus, run in a
   browser against the DOM. **Assert the surface still answers the turn-five question.**
   Report per-turn and per-episode rates separately.
3. **Latency, per stage, not global:** resolution p95 <100ms · manipulation→patch <50ms ·
   first skeleton <1.5s · full surface <4s.
4. **Component tiering:** record the T1/T2/T3 split per session. Synthesis rate is the
   long-run health metric and should trend toward zero.
5. **Grounding:** every rendered value traces to a `SourceRef`. A value with no
   provenance fails.
6. **Resolver degradation:** force 429 and timeout; assert visible degradation, never a
   hang and never a silent default.
7. **Accessibility:** automated axe per mode, **plus a documented manual screen-reader
   traversal checklist** — automated audits are known to pass pages that fail real users.

**Done when:** `npm run eval` produces a report with the confidence curve, per-turn and
per-episode rates, the latency table and the tier split; and `evals/README.md` explains
how to add a scenario.

---

# Wave 3 — sequential

## Agent H · Actions and approval

**Owns:** `src/actions/**` · **Depends on E, F**

Implement intent-bubbling end to end. **Widgets propose; they never mutate.** A
`ProposalCard` shows `ActionSpec.summarize(params)` — exactly what will happen, in plain
language — and nothing executes without explicit approval. Rejected proposals are
recorded, not discarded; they are signal.

**Test the invariant directly:** no path from an `InputEvent` to `execute()` exists that
does not pass through an approval. Write the test that tries to find one.

## Agent I · Tier 3 synthesis and promotion

**Owns:** `src/synthesis/**` · **Depends on H** · **Read [`ADR 0004`](decisions/0004-three-tier-components.md).**

Built last, on H's consent mechanism, so the exception is earned by observed misses
rather than assumed.

1. Triggered **only** by E's `SynthesisNeeded` — that is, low Tier 1 match confidence
   with no strong runner-up. Never by a guess.
2. The generated component **may only import Tier 1 primitives.** Enforce with a static
   import check **before render**. This is what carries accessibility and theming through
   generated code.
3. It must declare a name and a Zod props schema, like any library citizen.
4. It runs **sandboxed and marked `provisional`** until reviewed.
5. **Promotion is an approval**, reusing H's mechanism. On approval it becomes Tier 1 and
   is available to every future turn.
6. Provisional components are **never committed** — `.gitignore` already excludes
   `src/synthesis/provisional/`.

**Tests, and these must fail closed:** a component importing anything outside the
primitive set is rejected before render; a provisional component cannot escape the
sandbox without approval; a promoted component is indistinguishable from a hand-authored
Tier 1 entry.

---

## Cross-cutting definition of done

A package is done when **all** of these hold:

- [ ] `npm run typecheck` and `npm run build` pass
- [ ] Tests ship with the package and pass
- [ ] No file outside the owned path set was modified
- [ ] No new dependency was added without being raised
- [ ] No `any`; every `@ts-expect-error` names its reason
- [ ] Fixtures are committed; **no test hits a live API in CI**
- [ ] A `README.md` in the package explains its contract to the next agent
- [ ] Any deviation from this spec is recorded as an ADR in `Docs/decisions/`

## Invariants every agent must preserve

1. The deterministic core imports no React, no provider SDK, no storage client.
2. Every model output passes a Zod gate before it touches surface state.
3. The model classifies, extracts and arranges. It never decides anything material.
4. Citations resolve against a closed allowlist; unknown source ids are dropped.
5. Model confidence can only suppress. It never promotes.
6. Widgets propose; the user approves — side effects and library growth alike.
7. **Failures degrade visibly. No silent fallbacks.**
