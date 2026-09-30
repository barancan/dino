/**
 * Declared regions — M2 (`Docs/06-runtime-design.md`, "Fixing the four
 * smells": replaces the six-line hardcoded slot layout). Lives at the
 * isomorphic root, not under `./server`: it's plain shared data, read by
 * the composer's prompt AND by `DinoSurface`/`DinoProvider` (`@dino/react`)
 * to group and render the flat component list, and by `createDino`'s boot
 * validation. Nothing here is a secret.
 *
 * `kind` picks the DEFAULT container layout a region renders with
 * (`DinoSurface` keys a default on it); `columns` only means anything for
 * `"grid"`. `allow`, when present, is the closed set of catalog `type`s a
 * region will accept — absent means "any type". `cardTarget: true` marks
 * the ONE region a `card`-rung turn may write into (`principles.escalation`
 * / the three-rung gate, wired in `server/dino.ts`'s `turn()`).
 */
export interface RegionSpec {
  kind: "stack" | "grid" | "row";
  /** Only meaningful for `kind: "grid"`. */
  columns?: number;
  /** Shown to the composer in the system prompt, alongside the region's
   *  name — this is what "informed placement" means mechanically. */
  description?: string;
  /** Closed set of allowed catalog `type`s. Absent = any type. Validated at
   *  `createDino()` boot: every name here must exist in the catalog. */
  allow?: readonly string[];
  /** Marks the region a `card`-rung turn's `addComponent`/`updateProps` may
   *  target. At most one region may set this (`createDino` throws on two). */
  cardTarget?: boolean;
}

export interface Layout {
  regions: Record<string, RegionSpec>;
  /** The region a component with no explicit `slot` renders into. Must be
   *  a key of `regions` — validated at boot. */
  default: string;
}
