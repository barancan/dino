import { z } from "zod";
import { sourceRefSchema, type SourceRef } from "@/contracts/surface";
import type { ComponentMeta } from "../componentMeta";

const excerptSchema = z.object({
  id: z.string(),
  snippet: z.string(),
  source: sourceRefSchema,
  /** 0-1, rendered as a bar plus a percentage label — never color alone. */
  relevance: z.number().min(0).max(1).optional(),
});
export type Excerpt = z.infer<typeof excerptSchema>;

export const evidencePanelProps = z.object({
  id: z.string(),
  caption: z.string(),
  excerpts: z.array(excerptSchema),
  /** Excerpts the user has picked to carry into a draft or synthesis. */
  selectedIds: z.array(z.string()).optional(),
  layout: z.enum(["list", "columns"]).optional(),
  emptyState: z.object({ title: z.string(), description: z.string().optional() }).optional(),
});
export type EvidencePanelProps = z.infer<typeof evidencePanelProps>;

export const evidencePanelMeta: ComponentMeta = {
  type: "EvidencePanel",
  tier: 1,
  description:
    "Multiple source excerpts weighed side by side, each individually selectable to " +
    "carry into a draft, with a relevance meter and a link back to its source. Use for " +
    "INVESTIGATE ('what do we actually know about this') and SYNTHESIZE ('pull the " +
    "supporting quotes'). Choose over Prose when there are several distinct excerpts " +
    "to compare rather than one composed answer; choose over SourceTrace when the " +
    "excerpts themselves are the point rather than the provenance chain of a single " +
    "rendered value.",
  modes: ["INVESTIGATE", "SYNTHESIZE"],
  propsSchema: evidencePanelProps,
  manipulations: [
    {
      action: "select",
      payloadSchema: z.object({ componentId: z.string(), selectedIds: z.array(z.string()) }),
      describe: (payload) => {
        const { selectedIds } = payload as { selectedIds: string[] };
        return selectedIds.length === 0 ? "Clear selected evidence" : `Select ${selectedIds.length} excerpt(s)`;
      },
      fastPath: (payload) => {
        const { componentId, selectedIds } = payload as { componentId: string; selectedIds: string[] };
        return [{ op: "updateProps", id: componentId, props: { selectedIds } }];
      },
    },
    {
      action: "viewSource",
      payloadSchema: z.object({ sourceRef: sourceRefSchema }),
      describe: (payload) => `Show the source for “${(payload as { sourceRef: SourceRef }).sourceRef.label}”`,
      fastPath: (payload) => {
        const { sourceRef } = payload as { sourceRef: SourceRef };
        return [{ op: "updateData", path: "/ui/activeSourceId", value: sourceRef.recordId }];
      },
    },
  ],
};
