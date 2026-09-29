import { z } from "zod";
import { sourceRefSchema, type SourceRef } from "@/contracts/surface";
import type { ComponentMeta } from "../componentMeta";

const inlineSchema = z.object({
  text: z.string(),
  strong: z.boolean().optional(),
  /** A span grounded in evidence gets an inline citation marker. */
  source: sourceRefSchema.optional(),
});
export type ProseInline = z.infer<typeof inlineSchema>;

const blockSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("heading"), level: z.union([z.literal(1), z.literal(2), z.literal(3)]), text: z.string() }),
  z.object({ kind: z.literal("paragraph"), inline: z.array(inlineSchema).min(1) }),
  z.object({ kind: z.literal("list"), ordered: z.boolean().optional(), items: z.array(z.array(inlineSchema).min(1)) }),
  z.object({ kind: z.literal("quote"), inline: z.array(inlineSchema).min(1) }),
]);
export type ProseBlock = z.infer<typeof blockSchema>;

export const proseProps = z.object({
  blocks: z.array(blockSchema).min(1),
  /** Rung-one answers cap at 64ch in the rail; data surfaces stay uncapped. */
  capWidth: z.enum(["rail", "none"]).optional(),
  tone: z.enum(["default", "muted"]).optional(),
  size: z.enum(["sm", "md", "lg"]).optional(),
  /** A stable id so `updateData` patches can target "which source is active"
   *  without the component needing to know the surface's data shape. */
  activeSourceId: z.string().optional(),
});
export type ProseProps = z.infer<typeof proseProps>;

export const proseMeta: ComponentMeta = {
  type: "Prose",
  tier: 1,
  description:
    "Rung-one prose answer: structured heading/paragraph/list/quote blocks with " +
    "inline strong emphasis and per-span source citations. Use for a direct text " +
    "answer to a question — no table, no chart, no record collection. Choose over " +
    "RecordList when the answer is a sentence or two, not a set of things; choose " +
    "over EvidencePanel when there is one coherent answer rather than multiple " +
    "excerpts to weigh side by side. Every mode can render Prose as its rung-one " +
    "fallback when confidence for a richer component is low.",
  modes: ["LOCATE", "MONITOR", "INVESTIGATE", "COMPARE", "SYNTHESIZE", "DRAFT"],
  propsSchema: proseProps,
  manipulations: [
    {
      action: "citeSource",
      payloadSchema: z.object({ sourceRef: sourceRefSchema }),
      describe: (payload) => {
        const { sourceRef } = payload as { sourceRef: SourceRef };
        return `Show the source for “${sourceRef.label}”`;
      },
      fastPath: (payload) => {
        const { sourceRef } = payload as { sourceRef: SourceRef };
        return [{ op: "updateData", path: "/ui/activeSourceId", value: sourceRef.recordId }];
      },
    },
  ],
};
