import { z } from "zod";
import type { SourceRef, SurfacePatch } from "@/contracts/surface";
import { modeSchema } from "@/contracts/surface";

/**
 * The wire shape of `SurfacePatch` the composer's tool actually asks the model
 * to fill in — mirrors `src/contracts/surface.ts`'s `surfacePatchSchema`
 * exactly, field for field, with one deliberate difference: **every
 * previously-optional field is `.nullable()` instead of `.optional()`.**
 *
 * That is not a style choice. `strict: true` tool definitions (Agent F
 * requirement 3) compile the schema into a constrained decoding grammar, and
 * the constraint the spec names explicitly is "additionalProperties: false
 * with every property in required" — which only typechecks against a fixed
 * key set if nothing is actually optional. A model asked to omit a key under
 * that grammar cannot; a model asked to write `null` can. So the wire schema
 * says `null`, and `toSurfacePatch` below is the one place that reintroduces
 * "absent" for the real contract type, which DOES use `undefined`/omission
 * (see `src/contracts/surface.ts` and `src/surface/README.md`'s
 * undefined-deletes convention for `updateProps`/`updateData`).
 *
 * Kept as a real Zod object (not `z.record`) so `z.toJSONSchema` produces the
 * `additionalProperties: false` + fully-populated `required` shape strict
 * tool use needs, without hand-maintaining a parallel JSON Schema (Wave 0
 * convention: Zod is the single schema source).
 */
/**
 * `SourceRef` (`src/contracts/surface.ts`) is frozen and has an
 * `.optional()` `href` — fine for the real contract, wrong for a strict
 * tool schema, so it gets the same `.nullable()` treatment as everything
 * else here. `toWireSourceRef`/`fromWireSourceRef` are the two-line bridge.
 */
export const sourceRefWireSchema = z.object({
  packId: z.string(),
  recordId: z.string(),
  label: z.string(),
  href: z.string().nullable(),
});
export type SourceRefWire = z.infer<typeof sourceRefWireSchema>;

/** Exported alongside `sourceRefWireSchema` — `src/composer/proseSchema.ts`
 *  needs the exact same wire-safe `SourceRef` shape for its own tool, and
 *  re-declaring it a second time is exactly the drift risk this file's own
 *  doc comment warns against. */
export function fromWireSourceRef(wire: SourceRefWire): SourceRef {
  return { packId: wire.packId, recordId: wire.recordId, label: wire.label, ...(wire.href !== null ? { href: wire.href } : {}) };
}

const surfaceComponentWireSchema = z.object({
  id: z.string(),
  type: z.string(),
  props: z.record(z.string(), z.unknown()),
  children: z.array(z.string()).nullable(),
  slot: z.string().nullable(),
  provisional: z.boolean().nullable(),
});

export const patchWireSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("addComponent"),
    id: z.string(),
    component: surfaceComponentWireSchema,
    parent: z.string().nullable(),
    index: z.number().int().nonnegative().nullable(),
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
    /** `null` = clear provenance, an actual `SourceRef[]` = set it. The wire
     *  schema drops the third "leave untouched" state (plain `.optional()`
     *  absence) that `surfacePatchSchema` allows — the composer must always
     *  say one of the other two explicitly. Every rendered value must carry
     *  provenance (Agent F requirement 9), so "the model forgot to say" and
     *  "the model deliberately left provenance alone" should not be the same
     *  wire value; forcing an explicit choice here is the honest tradeoff. */
    sources: z.array(sourceRefWireSchema).nullable(),
  }),
  z.object({ op: z.literal("setMode"), mode: modeSchema }),
]);
export type PatchWire = z.infer<typeof patchWireSchema>;

/** Reintroduces `undefined`/omission for the real `SurfacePatch` contract
 *  type from the wire's `null`-means-absent convention. Pure, no validation
 *  beyond what `patchWireSchema.parse` already did. */
export function toSurfacePatch(wire: PatchWire): SurfacePatch {
  switch (wire.op) {
    case "addComponent":
      return {
        op: "addComponent",
        id: wire.id,
        component: {
          id: wire.component.id,
          type: wire.component.type,
          props: wire.component.props,
          ...(wire.component.children !== null ? { children: wire.component.children } : {}),
          ...(wire.component.slot !== null ? { slot: wire.component.slot } : {}),
          ...(wire.component.provisional !== null ? { provisional: wire.component.provisional } : {}),
        },
        ...(wire.parent !== null ? { parent: wire.parent } : {}),
        ...(wire.index !== null ? { index: wire.index } : {}),
      };
    case "updateProps":
      return { op: "updateProps", id: wire.id, props: wire.props };
    case "removeComponent":
      return { op: "removeComponent", id: wire.id };
    case "moveComponent":
      return { op: "moveComponent", id: wire.id, parent: wire.parent, index: wire.index };
    case "updateData":
      return {
        op: "updateData",
        path: wire.path,
        value: wire.value,
        sources: wire.sources === null ? null : wire.sources.map(fromWireSourceRef),
      };
    case "setMode":
      return { op: "setMode", mode: wire.mode };
  }
}

/** The tool's full input: one or more patches, applied as one atomic batch
 *  (Agent A's `applyBatch`) — never emitted one at a time as separate tool
 *  calls, so a partial, half-valid turn can never reach the surface. */
export const composeToolInputSchema = z.object({
  patches: z.array(patchWireSchema).min(1),
});
export type ComposeToolInput = z.infer<typeof composeToolInputSchema>;

export const COMPOSE_TOOL_NAME = "emit_surface_patches";

/** `z.toJSONSchema` output for `composeToolInputSchema`, the tool's
 *  `input_schema` in the Messages API request. Produced once at module load —
 *  the schema is static, only `ComposeInput` varies per request. */
export const composeToolJsonSchema: Record<string, unknown> = z.toJSONSchema(composeToolInputSchema) as Record<
  string,
  unknown
>;
