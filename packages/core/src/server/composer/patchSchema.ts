import { z } from "zod";
import type { SourceRef, SurfacePatch } from "../../contracts/surface";
import { toStrictJsonSchema } from "./jsonSchema";

/**
 * The wire shape of `SurfacePatch` the composer's tool actually asks the
 * model to fill in — mirrors `contracts/surface.ts`'s `surfacePatchSchemaFor`
 * exactly, field for field, with one deliberate difference: **every
 * previously-optional field is `.nullable()` instead of `.optional()`.**
 *
 * That is not a style choice. `strict: true` tool definitions compile the
 * schema into a constrained decoding grammar, and the constraint is
 * `additionalProperties: false` with every property in `required` — which
 * only typechecks against a fixed key set if nothing is actually optional.
 * A model asked to omit a key under that grammar cannot; a model asked to
 * write `null` can. So the wire schema says `null`, and `toSurfacePatch`
 * below is the one place that reintroduces "absent" for the real contract
 * type, which DOES use `undefined`/omission (see `contracts/surface.ts` and
 * `surface/README.md`'s undefined-deletes convention).
 *
 * REWRITTEN from `feature/poc-implementation`'s `src/composer/patchSchema.ts`:
 * `SourceRefWire.packId` -> `sourceId` (data sources are not a dino
 * concept — tools are, ADR 0009), and every schema here is a FACTORY over
 * the developer's `intents.schema` instead of a hardcoded `Mode` enum, so
 * `setMode`'s wire shape narrows to the real taxonomy.
 */
export const sourceRefWireSchema = z.object({
  sourceId: z.string(),
  recordId: z.string(),
  label: z.string(),
  href: z.string().nullable(),
});
export type SourceRefWire = z.infer<typeof sourceRefWireSchema>;

export function fromWireSourceRef(wire: SourceRefWire): SourceRef {
  return { sourceId: wire.sourceId, recordId: wire.recordId, label: wire.label, ...(wire.href !== null ? { href: wire.href } : {}) };
}

const surfaceComponentWireSchema = z.object({
  id: z.string(),
  type: z.string(),
  props: z.record(z.string(), z.unknown()),
  children: z.array(z.string()).nullable(),
  slot: z.string().nullable(),
  provisional: z.boolean().nullable(),
});

export const addComponentWire = z.object({
  op: z.literal("addComponent"),
  id: z.string(),
  component: surfaceComponentWireSchema,
  parent: z.string().nullable(),
  index: z.number().int().nonnegative().nullable(),
});
const updatePropsWire = z.object({
  op: z.literal("updateProps"),
  id: z.string(),
  props: z.record(z.string(), z.unknown()),
});
const removeComponentWire = z.object({ op: z.literal("removeComponent"), id: z.string() });
const moveComponentWire = z.object({
  op: z.literal("moveComponent"),
  id: z.string(),
  parent: z.string(),
  index: z.number().int().nonnegative(),
});
const updateDataWire = z.object({
  op: z.literal("updateData"),
  path: z.string(),
  value: z.unknown(),
  /** `null` = clear provenance, an actual `SourceRef[]` = set it. The
   *  wire schema drops the third "leave untouched" state the real
   *  contract allows — the composer must always say one of the other
   *  two explicitly. */
  sources: z.array(sourceRefWireSchema).nullable(),
});

export function patchWireSchemaFor<I extends string>(mode: z.ZodType<I>) {
  return z.discriminatedUnion("op", [
    addComponentWire,
    updatePropsWire,
    removeComponentWire,
    moveComponentWire,
    updateDataWire,
    z.object({ op: z.literal("setMode"), mode }),
  ]);
}
export type PatchWire<I extends string = string> = z.infer<ReturnType<typeof patchWireSchemaFor<I>>>;

/**
 * M2: the `card`-rung emit tool's own, STRUCTURALLY narrower grammar —
 * `addComponent`/`updateProps`/`updateData` only. No `removeComponent`,
 * `moveComponent` or `setMode` variant exists in this union at all, so a
 * `card` turn's model literally cannot express them — "structural, not
 * prompt discipline" (`Docs/06-runtime-design.md`, "The three-rung gate,
 * wired"), the same trick the bounded tool loop already uses for
 * termination. `cardTarget`-region membership (which `slot` a card may
 * write into) is NOT expressible in a JSON Schema literal union here — the
 * composer loop checks that post-hoc, as a typed `rung_restricted` failure,
 * via `PatchValidator.validateSlot`.
 */
export function cardPatchWireSchema() {
  return z.discriminatedUnion("op", [addComponentWire, updatePropsWire, updateDataWire]);
}
export type CardPatchWire = z.infer<ReturnType<typeof cardPatchWireSchema>>;

/** Reintroduces `undefined`/omission for the real `SurfacePatch<I>` contract
 *  type from the wire's `null`-means-absent convention. Pure, no validation
 *  beyond what `patchWireSchemaFor(...).parse` already did. */
export function toSurfacePatch<I extends string>(wire: PatchWire<I>): SurfacePatch<I> {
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

export const COMPOSE_TOOL_NAME = "emit_surface_patches";

/** The tool's full input: one or more patches, applied as one atomic batch
 *  (`applyBatch`) — never emitted one at a time as separate tool calls, so
 *  a partial, half-valid turn can never reach the surface. */
export function composeToolInputSchemaFor<I extends string>(mode: z.ZodType<I>) {
  return z.object({ patches: z.array(patchWireSchemaFor(mode)).min(1) });
}

/** `strict: true` tool `input_schema` for the emit tool, for this request's
 *  intent taxonomy. Built once per `createDino()` call (the taxonomy is
 *  fixed for the instance's lifetime), not per request. */
export function composeToolJsonSchemaFor<I extends string>(mode: z.ZodType<I>): Record<string, unknown> {
  return toStrictJsonSchema(composeToolInputSchemaFor(mode));
}

/** The `card`-rung emit tool's input schema — no `mode` param needed:
 *  `setMode` isn't in `cardPatchWireSchema`'s vocabulary at all. */
export function composeToolInputSchemaForCard() {
  return z.object({ patches: z.array(cardPatchWireSchema()).min(1) });
}
export function composeToolJsonSchemaForCard(): Record<string, unknown> {
  return toStrictJsonSchema(composeToolInputSchemaForCard());
}
