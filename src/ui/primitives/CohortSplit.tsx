"use client";

import { z } from "zod";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { formatNumber } from "../lib/format";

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

export interface CohortSplitComponentProps extends CohortSplitProps {
  ctx?: RenderContext;
}

export function CohortSplit({
  id,
  caption,
  boundary,
  metricLabel,
  leftLabel,
  rightLabel,
  leftValue,
  rightValue,
  leftCount,
  rightCount,
  selectedSide = null,
  emptyState,
  ctx = noopRenderContext(),
}: CohortSplitComponentProps) {
  const selectSide = (side: "left" | "right") => {
    const next = selectedSide === side ? null : side;
    ctx.reportInteraction("selecting");
    ctx.emit("selectSide", { componentId: id, selectedSide: next });
  };

  if (leftValue === 0 && rightValue === 0 && leftCount === 0 && rightCount === 0) {
    return (
      <div role="status" className="rounded-card border border-dashed border-border p-6 text-center">
        <p className="font-semibold">{emptyState?.title ?? "Not enough data to split"}</p>
        {emptyState?.description && <p className="mt-1 text-sm text-content-secondary">{emptyState.description}</p>}
      </div>
    );
  }

  const max = Math.max(Math.abs(leftValue), Math.abs(rightValue), 1);
  const leftPct = (Math.abs(leftValue) / max) * 100;
  const rightPct = (Math.abs(rightValue) / max) * 100;

  return (
    <figure aria-label={caption}>
      <figcaption className="text-xs font-semibold uppercase tracking-[-0.32px] text-content-tertiary">{caption}</figcaption>
      <p className="mt-0.5 text-sm text-content-secondary">{boundary}</p>
      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <button
          type="button"
          className="flex flex-col items-end gap-1 text-right"
          aria-pressed={selectedSide === "left"}
          onClick={() => selectSide("left")}
        >
          <span className="text-sm font-medium">
            {leftLabel}
            {leftCount !== undefined && <span className="ml-1 text-content-tertiary">({formatNumber(leftCount)})</span>}
          </span>
          <span className="flex w-full items-center justify-end gap-2">
            <span className="tabular-nums font-semibold text-viz-diverging-pos-500">{formatNumber(leftValue)}</span>
            <span className="h-3 flex-1 overflow-hidden rounded-l-pill bg-surface-secondary" style={{ maxWidth: 140 }}>
              <span
                className={cx(
                  "block h-full rounded-l-pill bg-viz-diverging-pos-500 transition-[width]",
                  selectedSide === "right" && "opacity-40",
                )}
                style={{ width: `${leftPct}%`, marginLeft: "auto" }}
              />
            </span>
          </span>
        </button>

        <div className="h-10 w-px bg-content-primary" aria-hidden="true" />

        <button
          type="button"
          className="flex flex-col items-start gap-1 text-left"
          aria-pressed={selectedSide === "right"}
          onClick={() => selectSide("right")}
        >
          <span className="text-sm font-medium">
            {rightLabel}
            {rightCount !== undefined && <span className="ml-1 text-content-tertiary">({formatNumber(rightCount)})</span>}
          </span>
          <span className="flex w-full items-center gap-2">
            <span className="h-3 flex-1 overflow-hidden rounded-r-pill bg-surface-secondary" style={{ maxWidth: 140 }}>
              <span
                className={cx(
                  "block h-full rounded-r-pill bg-viz-diverging-neg-500 transition-[width]",
                  selectedSide === "left" && "opacity-40",
                )}
                style={{ width: `${rightPct}%` }}
              />
            </span>
            <span className="tabular-nums font-semibold text-viz-diverging-neg-500">{formatNumber(rightValue)}</span>
          </span>
        </button>
      </div>
      <p className="mt-2 text-center text-xs text-content-tertiary">{metricLabel}</p>
    </figure>
  );
}

export const cohortSplitSpec: ComponentSpec = {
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
  render: (props, ctx) => <CohortSplit {...cohortSplitProps.parse(props)} ctx={ctx} />,
};
