# dino

**A generative UI runtime.** You install it, supply your components, your intent
taxonomy, your display principles, your models and your tools — and it drives your app's
interface from what the user is trying to do.

Three stages:

1. **Classify** — a typed sentence or a click on a generated element → a calibrated
   classification over *your* intents plus an escalation rung. Cheap classifier, ~100ms,
   no frontier model on the hot path.
2. **Compose** — a frontier model picks from *your* component catalog and emits **patches**
   against a persistent surface. It never regenerates the view.
3. **Render** — a React binding walks the surface; live updates queue behind whatever the
   user is touching; manipulations patch locally with no model call.

## The four principles

1. **Manipulation is prompting.** A click emits the same `InputEvent` a sentence does. One
   input pipeline, not two.
2. **Patches, not surfaces.** "Narrow this table" is a diff against the table that exists.
3. **Generating an interface is a cost, so gate it.** Most turns should stay in text. The
   hard problem is deciding *not* to generate.
4. **The library ratchets.** Reach for what exists before inventing; what gets invented is
   promoted, not discarded. *(Direction; Tier 3 synthesis is deferred.)*

## For developers

This is the real pattern `examples/pantry` runs — not illustrative pseudocode.
`examples/pantry/readme.compiles.test.ts` imports these exact symbols from the real
`dino.intents.ts`/`dino.config.ts` and type-checks them on every `pnpm -r typecheck`,
so this snippet cannot drift from the code silently.

```ts
// dino.intents.ts — SHARED (client + server), pure data, no secrets
import { defineIntents } from "@dino/core";
export const intents = defineIntents({
  FIND:    { what: "Look up whether ONE specific pantry item is in stock, how much, or where.",
             not_for: "Choosing what to cook (PLAN). What's running low or expiring (RESTOCK).",
             examples: ["is there any cumin left", "how much rice do we have"] },
  PLAN:    { what: "Decide WHAT TO COOK — meal or recipe ideas, given time or ingredients.",
             not_for: "Checking a single ingredient's stock (FIND). Shopping (RESTOCK).",
             examples: ["ideas for a quick lunch", "a vegetarian dinner for four"] },
  RESTOCK: { what: "Track the pantry over time: what's low, what's expiring, what to buy.",
             not_for: "One item's stock (FIND). Meal ideas (PLAN).",
             examples: ["what's about to go off", "which staples are nearly out"] },
});
export type Intent = (typeof intents)["names"][number];

// dino.config.ts — SERVER ONLY; a client import fails at bundle time
import { createDino, defineTool } from "@dino/core/server";
export const dino = createDino({
  intents,
  catalog: catalogMeta,                 // built by createCatalogMeta() over your X.meta.ts files
  models: {
    classifier: { provider: "typesafe",  apiKey: process.env.TYPESAFE_API_KEY!,  model: "jev-1.13.0" },
    composer:   { provider: "anthropic", apiKey: process.env.ANTHROPIC_API_KEY!, model: "claude-opus-5" },
  },
  tools: [searchPantryTool, expiringItemsTool, searchRecipesTool, adjustStockTool],
  principles: { voice: "A quiet kitchen assistant.", layout, escalation: { takeoverMinConfidence: 0.65, offerMinConfidence: 0.5 } },
  coldStart: pantryColdStart,           // deterministic, no model, no classifier call
});
export type AppDino = typeof dino;

// app/api/dino/[...path]/route.ts
import { dino } from "@/dino.config";
export const { GET, POST } = dino.handlers.next();

// Workspace.tsx  ("use client")
import { createDinoClient, createReactCatalog, DinoProvider, DinoSurface, DinoComposer } from "@dino/react";
const catalog = createReactCatalog([pantryTableSpec, answerSpec, stockTileSpec, recipeListSpec, recipeCardSpec]);
const client = createDinoClient({ endpoint: "/api/dino", intents, catalog });   // catalog WITH render; no keys
export function Workspace({ initialState }: { initialState: SurfaceState<Intent> }) {
  return (
    <DinoProvider client={client} initialState={initialState} catalog={catalog} layout={layout}>
      <DinoSurface /><DinoComposer />
    </DinoProvider>
  );
}
```

`I` — the union of your intent names — is inferred once from `defineIntents` and threaded
through every type. An unhandled intent is a compile error. The full shape, with tools and
principles, is in [`Docs/06-runtime-design.md`](Docs/06-runtime-design.md).

## What is on `main`

**M0 through M5**, verified rather than reported — all milestones in the approved design
are built:

- `@dino/core` is headless with zero React. Its `./server` subpath carries a
  `"browser": null` export condition — a `"use client"` module importing `createDino`
  fails the build with *Module not found*. Confirmed by building exactly that.
- The patch engine is generic over your taxonomy end to end, invertible, atomic, and
  fuzz-tested to byte-identical inverse recovery.
- `@dino/react` renders in a host with **no Tailwind** — plain CSS over `--dino-*` variables
  (`@dino/react/styles.css`); starter primitives, `DinoProvider`/`DinoSurface`/`DinoComposer`,
  the three-rung escalation gate, and action proposals with an explicit approve/reject gate
  are all built (M1–M3), prose principles and a non-overridable rule block on top (M4).
- `examples/pantry` is a kitchen pantry on local JSON — deliberately not the PM domain the
  project started in. The thesis, as an integration test against the real SDKs over a fake
  transport: *"do we have paprika"* composes a table through a fetch tool; *"only things
  expiring this week"* **amends that same table** — `updateProps`/`updateData`, no
  `removeComponent`, continuity `extend`.
- **`@dino/eval` (M5):** an evaluation library over a real `Dino` instance — episode runs
  (per-turn AND per-episode success rates, reported separately), per-stage latency against a
  budget, grounding (every rendered value traces to a `SourceRef`), T1/T2/T3 tiering (T3 is
  0 — deferred this milestone), resolver degradation (429/timeout/malformed, each a typed
  failure, never a throw), and confidence-vs-accuracy curve machinery — bucketing, per-bucket
  accuracy, a threshold recommender — unit-tested against the vendor's own synthetic 90%/40%
  curve. Runs entirely offline, over a fake transport.
- **The real curve:** a 228-item labeled corpus (`examples/pantry/evals/corpus.ts`), held out
  from every other example source, run against real Jev
  (`examples/pantry/evals/report.md`): mode 93.5% accurate at the 214/228 samples landing
  above 0.9 confidence; rung shows the SAME cliff shape the vendor's own evaluation did
  (93.3% above 0.9, down to 22–38% below 0.7). `DEFAULT_ESCALATION.takeoverMinConfidence`
  moved 0.75 → 0.65 on that evidence; latency p50=279ms p95=383ms on n=228.
- Failures are values throughout: a missing key streams a typed `not_configured` frame that
  names the config field, never a throw and never a substituted provider.

**Out of scope, seam kept, nothing stubbed behind it:** OpenAI composer, Tier 3 synthesis,
export, pinning, a persistent `ProposalStore`, non-Next adapters, non-React bindings.

**`0.1.0`, publishable — not published.** Versions are cut, changelogs written, builds and
`pnpm pack:dry` verified, and `pnpm check:tarball` passes: it packs the three tarballs, installs them
into a standalone copy of `examples/pantry` outside the workspace (a stranger's `next.config.ts`, no
`transpilePackages`, no `.env.local`) and runs typecheck, the offline tests, `next build` and the
browser guard against `dist/` — what `npm install` would actually deliver. Note the three must publish
together, core first: `@dino/react` and `@dino/eval` depend on `@dino/core@<version>` from the registry. `npm publish`/`pnpm publish` is a human's call, not run here.

Two env vars is the whole step to run it against real keys:

```bash
pnpm install
cd examples/pantry && cp .env.example .env.local   # TYPESAFE_API_KEY, ANTHROPIC_API_KEY
pnpm dev                                           # "do we have paprika" → "only things expiring this week"
```

## Documentation

| Doc | What's in it |
|---|---|
| [`Docs/06-runtime-design.md`](Docs/06-runtime-design.md) | **The approved design and milestones.** Start here. |
| [`Docs/07-m1-boundary.md`](Docs/07-m1-boundary.md) | What the composer/shell boundary turned out to be, written after building it |
| [`Docs/08-actions-and-freeze.md`](Docs/08-actions-and-freeze.md) | The M3 contract freeze — `DinoConfig`, `ComposeFrame`, `AnyTool` — and why `ActionTool.run` is structurally unreachable from the model |
| [`Docs/decisions/`](Docs/decisions/) | Nine ADRs — [0009](Docs/decisions/0009-a-runtime-not-an-app.md) is the reframe |
| [`Docs/00-concept.md`](Docs/00-concept.md) · [`01-architecture.md`](Docs/01-architecture.md) | The argument and the architecture as first written; still the rationale for the principles |
| [`Docs/02-research.md`](Docs/02-research.md) | The evidence base — generative-UI state of the art, the Jev evaluation |
| [`Docs/05-scope-review.md`](Docs/05-scope-review.md) | Why the first build was parked: a framework claim is proven by the seam, not the coverage |
| [`Docs/04-implementation-spec.md`](Docs/04-implementation-spec.md) | The earlier, over-scoped plan — superseded, kept as record |

## History

dino began as a PM workspace with a framework inside it. That build — 599 tests, one mode
end to end, live data, interaction freeze — is intact on
[`feature/poc-implementation`](../../tree/feature/poc-implementation) as reference. It is
not an example here: a second app built with the same core is what proves generality, and
that one was designed together with the core.
