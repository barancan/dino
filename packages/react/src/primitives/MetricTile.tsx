"use client";

import { z } from "zod";
import type { RenderContext } from "@dino/core";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";

/**
 * Starter primitive, lifted from `feature/poc-implementation`'s
 * `src/ui/primitives/MetricTile.tsx` + `.meta.ts` (M2,
 * `Docs/06-runtime-design.md` — "Code to lift" lists this file explicitly).
 * Ships with `modes: string[]` nowhere on it, same "a kit can't know the
 * developer's intent taxonomy" reasoning as `RecordList`/`Prose` — the
 * developer wraps it in their own `ComponentMeta<I>`
 * (`examples/pantry/components/StockTile.meta.ts`).
 *
 * REWRITTEN from the POC version: plain `.dino-metric-tile*` CSS classes
 * (styled in `theme.css` against `var(--dino-*)` tokens) instead of
 * Tailwind utilities — `examples/pantry` has no Tailwind pipeline, and
 * every starter primitive in this package renders with no Tailwind at all
 * (`Docs/06-runtime-design.md`, "Fixing the four smells"). Also drops the
 * POC's separate `StatusBadge`/`formatNumber`/`formatDelta` helper modules
 * (not lifted — out of scope for M2) in favor of small inline formatting;
 * a later milestone can reintroduce a shared `lib/format.ts` if more
 * primitives need it.
 */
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
  status: z.enum(["good", "warning", "serious", "critical"]).optional(),
  /** A short recent trend — rendered as a thin, non-interactive sparkline
   *  with a text summary as its real accessible content. */
  sparkline: z.array(z.number()).optional(),
  size: z.enum(["sm", "md", "lg"]).optional(),
  selected: z.boolean().optional(),
});
export type MetricTileProps = z.infer<typeof metricTileProps>;

export interface MetricTileComponentProps extends MetricTileProps {
  ctx?: RenderContext;
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}

function formatDelta(n: number): string {
  const sign = n > 0 ? "+" : "";
  return `${sign}${formatNumber(n)}`;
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
  const first = values[0]!;
  const last = values[values.length - 1]!;
  const direction = last > first ? "rising" : last < first ? "falling" : "flat";
  const summary = `Trend: ${direction}, from ${formatNumber(first)} to ${formatNumber(last)} over ${values.length} points`;
  return (
    <span className="dino-metric-tile-sparkline">
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false">
        <polyline points={points.join(" ")} fill="none" stroke="var(--dino-color-content-secondary)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="dino-sr-only">{summary}</span>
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

  return (
    <button
      type="button"
      onClick={drill}
      onMouseEnter={() => ctx.reportInteraction("hovering")}
      onMouseLeave={() => ctx.reportInteraction("idle")}
      aria-pressed={selected}
      className={cx("dino-metric-tile", `dino-metric-tile-${size}`, selected && "dino-metric-tile-selected")}
    >
      <span className="dino-metric-tile-label">
        {label}
        {status && <span className={cx("dino-metric-tile-status", `dino-metric-tile-status-${status}`)}>{status}</span>}
      </span>
      <span className="dino-metric-tile-value-row">
        <span className="dino-metric-tile-value">
          {typeof value === "number" ? formatNumber(value) : value}
          {unit && <span className="dino-metric-tile-unit">{unit}</span>}
        </span>
        {sparkline && sparkline.length > 1 && <Sparkline values={sparkline} />}
      </span>
      {delta && (
        <span
          className={cx(
            "dino-metric-tile-delta",
            delta.value === 0 && "dino-metric-tile-delta-flat",
            delta.value > 0 && "dino-metric-tile-delta-pos",
            delta.value < 0 && "dino-metric-tile-delta-neg",
          )}
        >
          <span aria-hidden="true">{delta.value === 0 ? "→" : delta.value > 0 ? "↑" : "↓"}</span>
          {formatDelta(delta.value)}
          {delta.sinceLabel && <span className="dino-metric-tile-delta-since">{delta.sinceLabel}</span>}
        </span>
      )}
    </button>
  );
}
