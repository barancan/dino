"use client";

import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { formatDelta, formatNumber } from "../lib/format";
import { StatusBadge } from "./shared/StatusBadge";
import { metricTileMeta, metricTileProps, type MetricTileProps } from "./MetricTile.meta";

export { metricTileProps, metricTileMeta, type MetricTileProps } from "./MetricTile.meta";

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
  ...metricTileMeta,
  render: (props, ctx) => <MetricTile {...metricTileProps.parse(props)} ctx={ctx} />,
};
