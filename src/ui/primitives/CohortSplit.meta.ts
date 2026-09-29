import { z } from "zod";
import type { ComponentMeta } from "../componentMeta";

export const cohortSplitProps = z.object({
  id: z.string(),
  caption: z.string(),
  /** What condition draws the boundary, e.g. "created before Sep 1". Shown as
   *  the chart's subtitle so the split reads as an argument, not a decoration. */
  boundary: z.string(),
  metricLabel: z.string(),
  leftLabel: z.string(),
  rightLabel: z.string(),
  leftValue: z.number(),
  rightValue: z.number(),
  leftCount: z.number().int().nonnegative().optional(),
  rightCount: z.number().int().nonnegative().optional(),
  selectedSide: z.enum(["left", "right"]).nullable().optional(),
  emptyState: z.object({ title: z.string(), description: z.string().optional() }).optional(),
});
export type CohortSplitProps = z.infer<typeof cohortSplitProps>;

export const cohortSplitMeta: ComponentMeta = {
  type: "CohortSplit",
  tier: 1,
  description:
    "Splits one population into two cohorts by a single boundary condition (a date, " +
    "a threshold, a flag) and compares one metric between them as a diverging bar from " +
    "a shared axis — direct-labeled, never color-only. Use for COMPARE ('before vs " +
    "after the migration') and INVESTIGATE ('does this differ for the group that " +
    "churned'). Choose over AttributeMatrix when there are exactly two groups and one " +
    "metric rather than many entities across many attributes.",
  modes: ["COMPARE", "INVESTIGATE"],
  propsSchema: cohortSplitProps,
  manipulations: [
    {
      action: "selectSide",
      payloadSchema: z.object({ componentId: z.string(), selectedSide: z.enum(["left", "right"]).nullable() }),
      describe: (payload) => {
        const { selectedSide } = payload as { selectedSide: "left" | "right" | null };
        return selectedSide === null ? "Clear the cohort focus" : `Focus the ${selectedSide} cohort`;
      },
      fastPath: (payload) => {
        const { componentId, selectedSide } = payload as { componentId: string; selectedSide: "left" | "right" | null };
        return [{ op: "updateProps", id: componentId, props: { selectedSide } }];
      },
    },
  ],
};
