import type { ComponentSpec } from "@/contracts/component";

/**
 * Everything a `ComponentSpec` carries except `render`: `type`, `tier`,
 * `description`, `modes`, `propsSchema`, `manipulations`. Pure data — no
 * JSX, no `"use client"`.
 *
 * Why this exists: every Tier 1 primitive file is `"use client"`
 * (`src/ui/primitives/*.tsx`, `src/ui/settings/*.tsx`), and importing that
 * module tree from a Next.js Route Handler breaks under Turbopack — a
 * plain, co-located data export (e.g. the old `proseSpec`) comes back
 * `undefined` at request time, confirmed in both `next build` and `next
 * dev` (see `Docs/composer-shell.md`, "A contract that fought us", for the
 * original repro against the now-deleted `monitorCatalogMeta.ts`).
 *
 * Each primitive is split in two: `X.meta.ts` (no `"use client"` — the
 * props schema, the description, the manipulations, and an `XMeta:
 * ComponentMeta` built from them) and `X.tsx` (`"use client"` — the React
 * component and `export const XSpec: ComponentSpec = { ...XMeta, render:
 * ... }`). `src/ui/catalogMeta.ts` aggregates every `.meta.ts` for
 * server-safe consumption; `src/ui/catalog.ts` aggregates every `.tsx`'s
 * full `ComponentSpec` for the client, as before. One source for the
 * schema data either way — `X.tsx` imports `XMeta` from `X.meta.ts` rather
 * than duplicating it, so there is nothing left to drift.
 */
export type ComponentMeta = Omit<ComponentSpec, "render">;
