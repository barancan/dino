import { z } from "zod";
import type { ProseBlock } from "../../contracts/frame";
import { toStrictJsonSchema } from "./jsonSchema";
import { sourceRefWireSchema, fromWireSourceRef } from "./patchSchema";

/**
 * M2: the rung-`text` emit tool's own schema — restores the structural
 * two-tool split M1 collapsed (`Docs/07-m1-boundary.md`, "The single-emit-
 * tool collapse"). Mirrors `@dino/react/primitives`'s `Prose` component's
 * own `proseProps` shape exactly (heading/paragraph/list, inline spans with
 * an optional strong/source), field for field, so a `"prose"` `TurnFrame`
 * can be handed straight to `<Prose>` with no conversion on the client
 * side — same "every previously-optional field is `.nullable()` instead of
 * `.optional()`" strict-tool convention `patchSchema.ts` already uses.
 */
const inlineWireSchema = z.object({
  text: z.string(),
  strong: z.boolean().nullable(),
  source: sourceRefWireSchema.nullable(),
});

const blockWireSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("heading"), level: z.union([z.literal(1), z.literal(2), z.literal(3)]), text: z.string() }),
  z.object({ kind: z.literal("paragraph"), inline: z.array(inlineWireSchema).min(1) }),
  z.object({ kind: z.literal("list"), ordered: z.boolean().nullable(), items: z.array(z.array(inlineWireSchema).min(1)) }),
]);
export type ProseBlockWire = z.infer<typeof blockWireSchema>;

export const PROSE_TOOL_NAME = "emit_prose";

export const proseToolInputSchema = z.object({ blocks: z.array(blockWireSchema).min(1) });
export type ProseToolInput = z.infer<typeof proseToolInputSchema>;

export function proseToolJsonSchema(): Record<string, unknown> {
  return toStrictJsonSchema(proseToolInputSchema);
}

/** Reintroduces `undefined`/omission from the wire's `null`-means-absent
 *  convention — same shape `toSurfacePatch` does for patches. */
export function toProseBlocks(wire: ProseToolInput): ProseBlock[] {
  return wire.blocks.map((block): ProseBlock => {
    if (block.kind === "heading") return { kind: "heading", level: block.level, text: block.text };
    if (block.kind === "paragraph") return { kind: "paragraph", inline: block.inline.map(toInlineSpan) };
    return { kind: "list", ...(block.ordered !== null ? { ordered: block.ordered } : {}), items: block.items.map((item) => item.map(toInlineSpan)) };
  });
}

function toInlineSpan(span: z.infer<typeof inlineWireSchema>) {
  return {
    text: span.text,
    ...(span.strong !== null ? { strong: span.strong } : {}),
    ...(span.source !== null ? { source: fromWireSourceRef(span.source) } : {}),
  };
}
