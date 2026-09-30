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
 *
 * GENERICS. `I` is the developer's intent taxonomy — captured once by
 * `defineIntents()` in ./intent.ts and inferred everywhere from there. Every type
 * here defaults `I = string` so the engine compiles with no parameter, and every
 * schema comes in two forms: a factory that narrows `mode` to a given enum, and a
 * default that accepts any string. The runtime narrows; the engine does not care.
 */

/**
 * The escalation ladder. FIXED — not developer-defined, unlike intents. A rung names
 * what the shell does mechanically (prose in the rail / a bounded card / the whole
 * canvas), and the gate, the composer's tool selection and the renderer all branch on
 * it. Developer-defined rungs would force every developer to reimplement the gate.
 * The *policy* — thresholds, which rungs are enabled — is display-principles config.
 *
 *   text      answer in prose, canvas untouched; may carry action proposals
 *   card      bounded addition into the card-target region; no remove/move/replace
 *   takeover  full patch vocabulary
 *
 * Three, not four. `inline` was declared for a year and implemented nowhere; its one
 * real use — a small action offered from a sentence — is an ActionProposal on `text`.
 */
export const RUNGS = ["text", "card", "takeover"] as const;
export const rungSchema = z.enum(RUNGS);
export type Rung = z.infer<typeof rungSchema>;

/** How a new intent relates to what is already on screen. `extend` is the default
 *  and the common case — a composer that regenerates every turn has failed. */
export const CONTINUITY = ["extend", "replace", "beside"] as const;
export const continuitySchema = z.enum(CONTINUITY);
export type Continuity = z.infer<typeof continuitySchema>;

export type ComponentId = string;
/** JSON-pointer-ish path into SurfaceState.data, e.g. "/records/pantry/item-7". */
export type DataPath = string;

/**
 * Where a value came from. `sourceId` is the tool that produced the record —
 * data sources are not a dino concept, tools are. Every value on screen must be
 * traceable; a rendered number with no SourceRef is a bug, not a rounding error.
 */
export const sourceRefSchema = z.object({
  sourceId: z.string(),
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
  /** A region declared in principles.layout. Validated at compose time. */
  slot: z.string().optional(),
  /** Tier 3 output, sandboxed and awaiting promotion. Deferred; the flag is kept so
   *  the seam exists. */
  provisional: z.boolean().optional(),
});
export type SurfaceComponent = z.infer<typeof surfaceComponentSchema>;

export interface SurfaceState<I extends string = string> {
  id: string;
  mode: I;
  root: ComponentId;
  /** Flat. Keyed by ComponentId. */
  components: Record<ComponentId, SurfaceComponent>;
  /** The separate data layer. Components bind into it by path. */
  data: Record<string, unknown>;
  provenance: Record<DataPath, SourceRef[]>;
  revision: number;
}

/**
 * Patches are the ONLY way surface state changes — whether the change came from
 * the composer, a user manipulation, or an upstream data change. One primitive,
 * three sources.
 *
 * Engine obligations (packages/core/src/surface): every patch is invertible and the
 * inverse is a LIST (see surface/README.md for why an `updateData` that auto-vivifies
 * and carries `sources` needs two inverse steps); batches are atomic; `updateData`
 * never restructures the component graph; an unknown ComponentId is rejected, never
 * coerced.
 */
export type SurfacePatch<I extends string = string> =
  | {
      op: "addComponent";
      id: ComponentId;
      component: SurfaceComponent;
      parent?: ComponentId;
      index?: number;
    }
  | { op: "updateProps"; id: ComponentId; props: Record<string, unknown> }
  | { op: "removeComponent"; id: ComponentId }
  | { op: "moveComponent"; id: ComponentId; parent: ComponentId; index: number }
  | {
      /**
       * The cheap path. Must stay cheap — it never touches `components`.
       *
       * `sources` carries the provenance FOR THIS VALUE, atomically with the write,
       * so a value and its source can never diverge. Deliberately no standalone
       * setProvenance op.
       *   absent       leave provenance at this path untouched
       *   SourceRef[]  set it
       *   null         clear it — null rather than undefined because the inverse of
       *                "wrote a sourced value where none existed" must survive JSON
       */
      op: "updateData";
      path: DataPath;
      value: unknown;
      sources?: SourceRef[] | null;
    }
  | { op: "setMode"; mode: I };

// ---- schemas: a factory over a mode enum, and an any-string default ----

const baseStateShape = {
  id: z.string(),
  root: z.string(),
  components: z.record(z.string(), surfaceComponentSchema),
  data: z.record(z.string(), z.unknown()),
  provenance: z.record(z.string(), z.array(sourceRefSchema)),
  revision: z.number().int().nonnegative(),
};

/** Narrows `mode` to the developer's taxonomy. Pass `intents.schema`. */
export const surfaceStateSchemaFor = <I extends string>(mode: z.ZodType<I>) =>
  z.object({ ...baseStateShape, mode });

/** Accepts any mode string. What the engine validates against; the runtime narrows. */
export const surfaceStateSchema = surfaceStateSchemaFor(z.string());

const patchOpsWithoutMode = [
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
  z.object({
    op: z.literal("updateData"),
    path: z.string(),
    value: z.unknown(),
    sources: z.array(sourceRefSchema).nullish(),
  }),
] as const;

export const surfacePatchSchemaFor = <I extends string>(mode: z.ZodType<I>) =>
  z.discriminatedUnion("op", [
    ...patchOpsWithoutMode,
    z.object({ op: z.literal("setMode"), mode }),
  ]);

export const surfacePatchSchema = surfacePatchSchemaFor(z.string());
