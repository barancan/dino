"use client";

import { z } from "zod";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { formatDelta, formatNumber } from "../lib/format";
import { statusSchema, StatusBadge } from "./shared/StatusBadge";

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

export interface MetricTileComponentProps extends MetricTileProps {
  ctx?: RenderContext;
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 64;
  const h = 20;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (w - 4) + 2;
    const y = h - 2 - ((v - min) / range) * (h - 4);
    return `${x},${y}`;
  });
  const direction = values[values.length - 1]! > values[0]! ? "rising" : values[values.length - 1]! < values[0]! ? "falling" : "flat";
  const summary = `Trend: ${direction}, from ${formatNumber(values[0]!)} to ${formatNumber(values[values.length - 1]!)} over ${values.length} points`;
  return (
    <span className="inline-block">
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false">
        <polyline
          points={points.join(" ")}
          fill="none"
          stroke="var(--color-viz-sequential-500)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="sr-only">{summary}</span>
    </span>
  );
}

export function MetricTile({
  id,
  label,
  value,
  unit,
  delta,
  status,
  sparkline,
  size = "md",
  selected = false,
  ctx = noopRenderContext(),
}: MetricTileComponentProps) {
  const drill = () => {
    ctx.reportInteraction("selecting");
    ctx.emit("drill", { componentId: id, selected: !selected });
  };

  const valueSize = { sm: "text-2xl", md: "text-3xl", lg: "text-5xl" }[size];

  return (
    <button
      type="button"
      onClick={drill}
      onMouseEnter={() => ctx.reportInteraction("hovering")}
      onMouseLeave={() => ctx.reportInteraction("idle")}
      aria-pressed={selected}
      className={cx(
        "flex w-full flex-col gap-1 rounded-card border p-4 text-left dino-elevated",
        selected ? "border-content-primary" : "border-border",
      )}
    >
      <span className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-[-0.32px] text-content-tertiary">
        {label}
        {status && <StatusBadge label={status[0]!.toUpperCase() + status.slice(1)} status={status} />}
      </span>
      <span className="flex items-end justify-between gap-3">
        <span className={cx("font-semibold tabular-nums tracking-[-0.05em]", valueSize)}>
          {typeof value === "number" ? formatNumber(value) : value}
          {unit && <span className="ml-1 text-base font-medium text-content-secondary">{unit}</span>}
        </span>
        {sparkline && sparkline.length > 1 && <Sparkline values={sparkline} />}
      </span>
      {delta && (
        <span
          className={cx(
            "flex items-center gap-1 text-sm font-medium tabular-nums",
            delta.value === 0 && "text-content-secondary",
            delta.value > 0 && "text-viz-diverging-pos-500",
            delta.value < 0 && "text-viz-diverging-neg-500",
          )}
        >
          <span aria-hidden="true">{delta.value === 0 ? "→" : delta.value > 0 ? "↑" : "↓"}</span>
          {formatDelta(delta.value)}
          {delta.sinceLabel && <span className="text-content-tertiary">{delta.sinceLabel}</span>}
        </span>
      )}
    </button>
  );
}

export const metricTileSpec: ComponentSpec = {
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
  render: (props, ctx) => <MetricTile {...metricTileProps.parse(props)} ctx={ctx} />,
};
