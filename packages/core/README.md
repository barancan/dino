# `@dino/core`

Headless runtime: intent classification, patch-based surface composition,
live rendering state. Zero React. See `Docs/06-runtime-design.md` for the
approved design and `Docs/07-m1-boundary.md` for what the boundaries below
turned out to be once built.

## Two entry points

```
@dino/core            isomorphic — safe to import from client code
@dino/core/server      createDino(), the resolver, the composer loop, request
                        handlers. "browser": null — importing this from
                        anything that ships to a browser fails at bundle time.
```

Nothing under `./server` is reachable from `.`; nothing under `./server`
imports React.

## `.` — the isomorphic root

- **Contracts** (`src/contracts`): `defineIntents`, `SurfaceState`,
  `SurfacePatch`, `ComponentMeta`, `IntentResult`, `TurnFrame`, `AnyTool`
  (currently `FetchTool` only — `ActionTool` arrives at M3), and their Zod
  schemas. Generic over `I`, the developer's intent taxonomy, captured once
  by `defineIntents()` and inferred everywhere; every contract defaults
  `I = string` so the engine compiles with no parameter.
- **`src/surface`**: the patch engine (`applyPatch`/`applyBatch`,
  `createHistory`/`commit`/`undo`/`redo`, `serialize`/`deserialize`). Pure
  data structures, no AI in the loop — see `src/surface/README.md`. Moved
  verbatim from `feature/poc-implementation` at M0; **not** generic over
  `I` (it operates on the default `SurfaceState`/`SurfacePatch`, i.e.
  `I = string`) — see "What fought us" below.
- **`createCatalogMeta(entries)`** (`src/catalog`): builds a typed lookup
  over the developer's `ComponentMeta<I>` entries — `list()`, `get(type)`,
  `forIntent(intent)`. Throws eagerly on a duplicate `type`.
- **Runtime primitives** (`src/runtime`), moved verbatim from
  `feature/poc-implementation`'s `src/shell/`:
  - `createFreezeQueue` / `reportInteraction` / `submitExternalBatch` — the
    interaction-freeze discipline (ADR 0006): the thing being touched never
    moves while it is being touched.
  - `dispatchManipulation` — "manipulation is prompting", the wiring from a
    click to either a `fastPath` patch or an `InputEvent` for the resolver.
  - `gate` — the confidence gate (take/offer/text). Built and tested; **not
    called by `dino.turn()` in M1** — the 3-rung gate *policy* is M2 scope.
    The seam exists, nothing is built behind it yet.
  - `readNdjson` / `ndjsonLine` / `ndjsonStream` — the NDJSON transport
    `dino.turn()`'s stream rides on, both directions.

## `./server` — `createDino`

```ts
import { createDino, defineTool } from "@dino/core/server";

export const dino = createDino({
  intents,                 // from defineIntents(), shared with the client
  catalog,                 // createCatalogMeta([...]) — no render
  models: {
    classifier: { provider: "typesafe", apiKey: process.env.TYPESAFE_API_KEY!, model: "jev-1.13.0" },
    composer:   { provider: "anthropic", apiKey: process.env.ANTHROPIC_API_KEY!, model: "claude-opus-5" },
  },
  tools: [searchPantryTool],   // fetch tools only in M1
  principles: { voice: "..." },
});
```

`createDino` validates eagerly — an unknown composer model id, a duplicate
tool name, a catalog entry whose `modes` names an intent outside
`intents.names` — and **throws at boot, not at first request.** A missing
`apiKey` does **not** throw: `not_configured` is a valid runtime state
(there may be no keys in this environment at all), not a boot error.

### `dino.turn(event, state, recent)`

One `AsyncGenerator<TurnFrame<I>>`: resolve → scope pre-selection → the
bounded composer tool loop, as a single stream.

1. **Resolve** (`server/resolver`): classifies the event via Typesafe Jev.
   Never throws — a 429, timeout, or malformed response returns a typed
   `IntentFailure`, yielded as `{ kind: "resolve", outcome }` then
   `{ kind: "failure", reason, detail }`. No fallback, ever (ADR 0002).
2. **Scope pre-selection**: a confident scope (`>= thresholds.scope.confidence`)
   narrows the fetch tools offered to the composer to those whose `scopes`
   include it; a hesitant one narrows nothing.
3. **Compose** (`server/composer/loop.ts`): a bounded tool loop over
   `@anthropic-ai/sdk`'s `messages.stream()`. Fetch tools run inside the
   loop; on the last of `LIMITS.maxIterations`, only the emit tool
   (`emit_surface_patches`) is offered, so the model structurally cannot
   avoid concluding. Ends in exactly one `{ kind: "patches" }` or
   `{ kind: "failure" }` frame.

`dino.resolve()` and `dino.coldStart()` (a stub returning `null` — M2)
are also on the instance; see `Dino<I>` in `src/server/dino.ts`.

### `dino.handlers`

```ts
export const { GET, POST } = dino.handlers.next();
```

WHATWG `Request` → `Promise<Response>`; `next()` is a thin two-line
adapter. Routes on the request's own pathname suffix: `POST .../turn`
streams NDJSON `TurnFrame`s; `GET .../health` returns
`{ classifier: { provider, configured }, composer: { provider, configured } }`
— booleans only, never a key.

## Testing

`pnpm --filter @dino/core test`. The composer loop and `createDino`'s
`handlers.fetch()` are exercised directly with fake `SystemOneCaller`/`fetch`
injections here; the full tool loop against the **real** `@anthropic-ai/sdk`
and `@typesafe-ai/sdk` clients (over a fake HTTP transport) is exercised in
`examples/pantry/dino.turn.integration.test.ts` — see that file and
`Docs/07-m1-boundary.md`.
