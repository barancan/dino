import { z } from "zod";
import { statusSchema } from "./shared/StatusBadge";
import type { ComponentMeta } from "../componentMeta";

const deltaItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  detail: z.string().optional(),
  /** Positive = improved/grew, negative = declined. Direction is encoded by an
   *  arrow glyph AND the diverging color pair — never color alone. */
  delta: z.number(),
  /** Override the auto-formatted delta text, e.g. "+12%" instead of "+12". */
  deltaLabel: z.string().optional(),
  since: z.string(),
  status: statusSchema.optional(),
});
export type DeltaItem = z.infer<typeof deltaItemSchema>;

export const deltaListProps = z.object({
  id: z.string(),
  caption: z.string(),
  items: z.array(deltaItemSchema),
  expandedIds: z.array(z.string()).optional(),
  emptyState: z.object({ title: z.string(), description: z.string().optional() }).optional(),
  /** Reference time for relative timestamps — pinned for reproducible exports. */
  now: z.string().optional(),
});
export type DeltaListProps = z.infer<typeof deltaListProps>;

export const deltaListMeta: ComponentMeta = {
  type: "DeltaList",
  tier: 1,
  description:
    "A feed of recent changes, each with a signed delta (up/down, arrow + diverging " +
    "color + text — never color alone), a relative timestamp and an optional " +
    "disclosure detail. Use for MONITOR ('what moved since yesterday'). Choose over " +
    "RecordList when the point is the CHANGE itself (a delta, a direction, when it " +
    "happened) rather than the record's current attributes; choose over Timeline when " +
    "items are independent recent deltas rather than an ordered sequence of events on " +
    "one subject.",
  modes: ["MONITOR"],
  propsSchema: deltaListProps,
  manipulations: [
    {
      action: "expand",
      payloadSchema: z.object({ componentId: z.string(), expandedIds: z.array(z.string()) }),
      describe: (payload) => {
        const { expandedIds } = payload as { expandedIds: string[] };
        return expandedIds.length === 0 ? "Collapse all details" : `Expand ${expandedIds.length} item(s)`;
      },
      fastPath: (payload) => {
        const { componentId, expandedIds } = payload as { componentId: string; expandedIds: string[] };
        return [{ op: "updateProps", id: componentId, props: { expandedIds } }];
      },
    },
  ],
};
