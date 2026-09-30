# `@dino/react`

The React binding: `createDinoClient`, `DinoProvider` (the runtime loop),
`DinoSurface` (the renderer), `DinoComposer` (default input/rail/degraded
UI), `useDino()`, and starter primitives. Never imports `@dino/core/server`
— nothing here can hold a key.

## The 30 lines

```tsx
// Workspace.tsx — "use client"
import { createDinoClient, createReactCatalog, DinoProvider, DinoSurface, DinoComposer } from "@dino/react";
import { intents } from "./dino.intents";
import { pantryTableSpec } from "./components/PantryTable";

const catalog = createReactCatalog([pantryTableSpec]);   // catalog WITH render; no keys
const client = createDinoClient({ endpoint: "/api/dino", intents, catalog });

export function Workspace() {
  return (
    <DinoProvider client={client} initialState={initialState} catalog={catalog}>
      <DinoSurface />
      <DinoComposer />
    </DinoProvider>
  );
}
```

`createDinoClient`'s config has no field a key could go in: `{ endpoint,
intents, catalog, fetch? }`.

## `DinoProvider`

The runtime loop, moved (behavior, not markup) from
`feature/poc-implementation`'s `src/shell/Shell.tsx`. Owns the patch
history (via `@dino/core`'s surface engine), the interaction-freeze queue,
the manipulation dispatcher, and the transcript. Exposes all of it through
`useDino()`:

```ts
const { state, transcript, submitUtterance, makeContext, pushExternal } = useDino<Intent>();
```

- `state` — the current `SurfaceState<I>`.
- `transcript` — one entry per turn: `resolving` → `composing` → `done` |
  `failed`, the last carrying a typed `{ reason, detail }`.
- `submitUtterance(text)` — enters an utterance as this turn's `InputEvent`.
- `makeContext(componentId)` — builds the `RenderContext` a primitive needs
  (`DinoSurface` calls this once per node); a click's `emit()` tries the
  component's `fastPath` first, and only calls the server when that returns
  `null`.
- `pushExternal(patches)` — what a host wires `ExternalChange` to (a poll, a
  webhook); the SAME primitive as a user manipulation, routed through the
  same freeze queue.

## `DinoSurface`

The tree walk over the flat, ID-referenced component graph, moved from
`SurfaceRenderer.tsx`. M1 renders into one region; declared multi-region
layout is M2.

## `DinoComposer` / `DegradedState`

A minimal default: input, transcript rail, and a legible degraded state per
`TurnFrame` failure reason — never a blank screen, never a generic error
(`Docs/decisions/0002-jev-direct.md`). Optional — build your own against
`useDino()` instead.

**`DinoSurface`, `DinoComposer`, and `DegradedState` use plain CSS, not
Tailwind utility classes.** They render in a host with no Tailwind
pipeline at all — this example app (`examples/pantry`) has none. Starter
kit primitives (`RecordList`, `Prose`) do too, for the same reason: this
milestone found that "plain CSS everywhere except the runtime chrome" was
the honest MVP, not "everywhere except three specific components" — see
`Docs/07-m1-boundary.md`.

## `theme.css`

```tsx
import "@dino/react/theme.css";
```

Plain `:root { --dino-*: ...; }` custom properties (light/dark, both
explicit) plus the `.dino-*` component rules the runtime chrome above uses.
Deliberately **not** a Tailwind `@theme` block — that at-rule is meaningless
outside Tailwind's own build step, and an unprocessed one is just a browser
silently dropping every token underneath it.

### Using this in a Tailwind v4 host

If your own app already runs Tailwind v4 and you want `--dino-*` tokens
available as Tailwind utilities too, map them once in your own CSS:

```css
@import "tailwindcss";
@theme inline {
  --color-dino-background: var(--dino-color-background);
  /* ...one line per token you want as a Tailwind utility */
}
```

## Starter primitives (`@dino/react/primitives`)

`RecordList` and `Prose` — component + Zod props schema + types, **no**
`ComponentMeta`. A starter kit can't know the developer's intent taxonomy;
wrap it:

```ts
// PantryTable.meta.ts — no "use client"
export const pantryTableMeta: ComponentMeta<Intent> = {
  type: "PantryTable",
  tier: 1,
  description: "...",
  modes: ["FIND", "RESTOCK"],
  propsSchema: recordListProps,       // reused, not re-declared
};

// PantryTable.tsx — "use client"
export const pantryTableSpec: ComponentSpec<Intent> = {
  ...pantryTableMeta,
  render: (props, ctx) => <RecordList {...recordListProps.parse(props)} ctx={ctx} />,
};
```

The `.meta.ts`/`.tsx` split matters for the same reason it did in
`feature/poc-implementation`: every primitive file is `"use client"`, and
`@dino/core/server`'s composer loop (which builds the catalog prompt) must
never pull a React module into a Route Handler's module graph.

## Testing

`pnpm --filter @dino/react test` — component tests (`@testing-library/react`
+ jsdom) for the primitives, `DegradedState`, and a `DinoProvider` +
`DinoSurface` integration test against a fake `DinoClient`.
