import { z } from "zod";
import type { ComponentMeta } from "../componentMeta";
import { statusSchema } from "./shared/StatusBadge";

export const metricTileProps = z.object({
  id: z.string(),
  label: z.string(),
  value: z.union([z.number(), z.string()]),
  unit: z.string().optional(),
  delta: z
    .object({
      value: z.number(),
      sinceLabel: z.string().optional(),
    })
    .optional(),
  status: statusSchema.optional(),
  /** A short recent trend — rendered as a thin, non-interactive sparkline with
   *  a text summary as its real accessible content (a stat tile is the one
   *  dataviz form the skill exempts from a mandatory hover layer). */
  sparkline: z.array(z.number()).optional(),
  size: z.enum(["sm", "md", "lg"]).optional(),
  selected: z.boolean().optional(),
});
export type MetricTileProps = z.infer<typeof metricTileProps>;

export const metricTileMeta: ComponentMeta = {
  type: "MetricTile",
  tier: 1,
  description:
    "A single headline number with an optional signed delta, status and recent-trend " +
    "sparkline. This is the 'not a chart' answer — use it when the job is one " +
    "magnitude, not a distribution or a comparison. Use for MONITOR ('what's cycle " +
    "health right now') and INVESTIGATE drill-downs. Choose over DeltaList when there " +
    "is exactly one headline metric rather than a feed of several; choose over " +
    "CohortSplit when there is nothing to split against. The tile itself is the drill " +
    "affordance — clicking it focuses the metric for follow-up.",
  modes: ["MONITOR", "INVESTIGATE"],
  propsSchema: metricTileProps,
  manipulations: [
    {
      action: "drill",
      payloadSchema: z.object({ componentId: z.string(), selected: z.boolean() }),
      describe: (payload) => {
        const { selected } = payload as { selected: boolean };
        return selected ? "Focus this metric" : "Unfocus this metric";
      },
      fastPath: (payload) => {
        const { componentId, selected } = payload as { componentId: string; selected: boolean };
        return [{ op: "updateProps", id: componentId, props: { selected } }];
      },
    },
  ],
};
