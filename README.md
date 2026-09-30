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

```ts
// dino.intents.ts — shared by client and server; pure data
export const intents = defineIntents({
  FIND:    "Find whether a specific item exists, by name or narrow filter.",
  PLAN:    "Decide what to cook from what is on hand.",
  RESTOCK: "Track what is running low or expiring.",
});

// dino.config.ts — server only; a client import fails at bundle time
export const dino = createDino({ intents, catalog, models, tools, principles });

// app/api/dino/[...path]/route.ts
export const { GET, POST } = dino.handlers.next();

// Workspace.tsx
<DinoProvider client={createDinoClient({ endpoint: "/api/dino", intents, catalog })}>
  <DinoSurface /><DinoComposer />
</DinoProvider>
```

`I` — the union of your intent names — is inferred once from `defineIntents` and threaded
through every type. An unhandled intent is a compile error. The full shape, with tools and
principles, is in [`Docs/06-runtime-design.md`](Docs/06-runtime-design.md).

## What is on `main`

**M0 + M1**, verified rather than reported:

- `@dino/core` is headless with zero React. Its `./server` subpath carries a
  `"browser": null` export condition — a `"use client"` module importing `createDino`
  fails the build with *Module not found*. Confirmed by building exactly that.
- The patch engine is generic over your taxonomy end to end, invertible, atomic, and
  fuzz-tested to byte-identical inverse recovery. 95.75% line coverage.
- `@dino/react` renders in a host with **no Tailwind** — plain CSS over `--dino-*` variables.
- `examples/pantry` is a kitchen pantry on local JSON — deliberately not the PM domain the
  project started in. The thesis, as an integration test against the real SDKs over a fake
  transport: *"do we have paprika"* composes a table through a fetch tool; *"only things
  expiring this week"* **amends that same table** — `updateProps`/`updateData`, no
  `removeComponent`, continuity `extend`.
- 203 tests. Failures are values: a missing key streams a typed `not_configured` frame that
  names the config field, never a throw and never a substituted provider.

**Not built yet:** action tools and the approval gate (M3), the deterministic cold start and
the 3-rung policy (M2), prose principles in the prompt and Tailwind-free primitives (M4), the
eval package and `0.1.0` (M5). Each has its seam; nothing is stubbed behind it.

**Not yet run against real keys.** Setting two env vars is the whole step:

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
