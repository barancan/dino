import { z } from "zod";
import { sourceRefSchema } from "@/contracts/surface";
import { statusSchema } from "./shared/StatusBadge";
import type { ComponentMeta } from "../componentMeta";

const timelineEventSchema = z.object({
  id: z.string(),
  at: z.string(),
  title: z.string(),
  detail: z.string().optional(),
  actor: z.string().optional(),
  status: statusSchema.optional(),
  sources: z.array(sourceRefSchema).optional(),
});
export type TimelineEvent = z.infer<typeof timelineEventSchema>;

export const timelineProps = z.object({
  id: z.string(),
  caption: z.string(),
  events: z.array(timelineEventSchema),
  /** The subject the timeline is about, shown as a heading above the list. */
  subject: z.string().optional(),
  selectedEventId: z.string().optional(),
  expandedIds: z.array(z.string()).optional(),
  density: z.enum(["compact", "comfortable"]).optional(),
  emptyState: z.object({ title: z.string(), description: z.string().optional() }).optional(),
  now: z.string().optional(),
});
export type TimelineProps = z.infer<typeof timelineProps>;

export const timelineMeta: ComponentMeta = {
  type: "Timeline",
  tier: 1,
  description:
    "An ordered sequence of dated events about ONE subject (an issue's history, a " +
    "cycle's log), each selectable and optionally expandable to its evidence. Use for " +
    "MONITOR ('how did this get here') and INVESTIGATE ('walk me through what " +
    "happened'). Choose over DeltaList when events are ordered and about a single " +
    "subject rather than a flat feed of independent deltas across many subjects.",
  modes: ["MONITOR", "INVESTIGATE"],
  propsSchema: timelineProps,
  manipulations: [
    {
      action: "selectEvent",
      payloadSchema: z.object({ componentId: z.string(), eventId: z.string() }),
      describe: (payload) => `Focus the event ${(payload as { eventId: string }).eventId}`,
      fastPath: (payload) => {
        const { componentId, eventId } = payload as { componentId: string; eventId: string };
        return [{ op: "updateProps", id: componentId, props: { selectedEventId: eventId } }];
      },
    },
    {
      action: "expand",
      payloadSchema: z.object({ componentId: z.string(), expandedIds: z.array(z.string()) }),
      describe: (payload) => {
        const { expandedIds } = payload as { expandedIds: string[] };
        return expandedIds.length === 0 ? "Collapse all event details" : `Expand ${expandedIds.length} event(s)`;
      },
      fastPath: (payload) => {
        const { componentId, expandedIds } = payload as { componentId: string; expandedIds: string[] };
        return [{ op: "updateProps", id: componentId, props: { expandedIds } }];
      },
    },
  ],
};
