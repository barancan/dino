import { z } from "zod";

/**
 * Surface state: a FLAT component list with ID references, plus a SEPARATE data
 * model. Not a nested tree.
 *
 * Why flat: a model can revise one component by id without rewriting its ancestors.
 * Nested trees force a rewrite of every ancestor to change a leaf, which is the
 * regeneration behaviour that produces the 74.9% -> 37.3% episode collapse.
 *
 * Why the data layer is separate: filtering, drilling and re-scoping change VALUES.
 * The component graph never moves. See Docs/decisions/0003-patches-not-regeneration.md
 */

export const MODES = [
  "LOCATE",
  "MONITOR",
  "INVESTIGATE",
  "COMPARE",
  "SYNTHESIZE",
  "DRAFT",
] as const;

/** The escalation ladder. Most turns stay on "text" — the hard problem is
 *  deciding NOT to generate an interface. */
export const RUNGS = ["text", "inline", "card", "takeover"] as const;

/** How a new intent relates to what is already on screen. "extend" is the
 *  default and the common case. */
export const CONTINUITY = ["extend", "replace", "beside"] as const;

export const modeSchema = z.enum(MODES);
export const rungSchema = z.enum(RUNGS);
export const continuitySchema = z.enum(CONTINUITY);

export type Mode = z.infer<typeof modeSchema>;
export type Rung = z.infer<typeof rungSchema>;
export type Continuity = z.infer<typeof continuitySchema>;

export type ComponentId = string;
/** JSON-pointer-ish path into SurfaceState.data, e.g. "/cohorts/churned/count". */
export type DataPath = string;

export const sourceRefSchema = z.object({
  packId: z.string(),
  recordId: z.string(),
  label: z.string(),
  href: z.string().optional(),
});
export type SourceRef = z.infer<typeof sourceRefSchema>;

export const surfaceComponentSchema = z.object({
  id: z.string(),
  /** Key into the component catalog. */
  type: z.string(),
  props: z.record(z.string(), z.unknown()),
  /** ID references — never structural nesting. */
  children: z.array(z.string()).optional(),
  slot: z.string().optional(),
  /** Tier 3 output, sandboxed and awaiting promotion. */
  provisional: z.boolean().optional(),
});
export type SurfaceComponent = z.infer<typeof surfaceComponentSchema>;

export const surfaceStateSchema = z.object({
  id: z.string(),
  mode: modeSchema,
  root: z.string(),
  /** Flat. Keyed by ComponentId. */
  components: z.record(z.string(), surfaceComponentSchema),
  /** The separate data layer. Components bind into it by path. */
  data: z.record(z.string(), z.unknown()),
  /** Every value on screen must be traceable. A rendered number with no
   *  SourceRef is a bug, not a rounding error. */
  provenance: z.record(z.string(), z.array(sourceRefSchema)),
  revision: z.number().int().nonnegative(),
});
export type SurfaceState = z.infer<typeof surfaceStateSchema>;

/**
 * Patches are the ONLY way surface state changes — whether the change came from
 * the composer, a user manipulation, or an upstream data change. One primitive,
 * three sources.
 *
 * Reducer obligations (agent A): every patch is invertible; batches are atomic;
 * `updateData` may never restructure the component graph; an unknown ComponentId
 * is rejected, never coerced.
 */
export const surfacePatchSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("addComponent"),
    id: z.string(),
    component: surfaceComponentSchema,
    parent: z.string().optional(),
    index: z.number().int().nonnegative().optional(),
  }),
  z.object({
    op: z.literal("updateProps"),
    id: z.string(),
    props: z.record(z.string(), z.unknown()),
  }),
  z.object({ op: z.literal("removeComponent"), id: z.string() }),
  z.object({
    op: z.literal("moveComponent"),
    id: z.string(),
    parent: z.string(),
    index: z.number().int().nonnegative(),
  }),
  /**
   * The cheap path. Must stay cheap — it never touches `components`.
   *
   * `sources` carries the provenance FOR THIS VALUE, atomically with the write,
   * so a value and its source can never diverge. This is the only way provenance
   * changes: there is deliberately no standalone setProvenance op, because a
   * provenance write that can drift from the value it describes is worse than
   * none at all.
   *
   *   absent      leave provenance at this path untouched
   *   SourceRef[] set provenance at this path
   *   null        clear provenance at this path
   *
   * `null` rather than `undefined` because the inverse of "wrote a sourced value
   * where none existed" must be expressible in JSON, and absent-vs-undefined is
   * indistinguishable once serialized.
   */
  z.object({
    op: z.literal("updateData"),
    path: z.string(),
    value: z.unknown(),
    sources: z.array(sourceRefSchema).nullish(),
  }),
  z.object({ op: z.literal("setMode"), mode: modeSchema }),
]);
export type SurfacePatch = z.infer<typeof surfacePatchSchema>;
