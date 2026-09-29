import { z } from "zod";
import { cx } from "../../lib/cx";

export const statusSchema = z.enum(["good", "warning", "serious", "critical"]);
export type Status = z.infer<typeof statusSchema>;

/**
 * Status is a reserved, fixed scale (never a categorical series) and — per the
 * dataviz skill — status color is NEVER carried alone: every badge pairs its
 * color with a distinct glyph AND a text label, so meaning survives grayscale,
 * colorblindness and a screen reader alike.
 */
const GLYPH: Record<Status, string> = {
  good: "✓", // check
  warning: "▲", // triangle
  serious: "◆", // diamond
  critical: "✕", // cross
};

const CLASS: Record<Status, string> = {
  good: "text-viz-status-good border-viz-status-good/30 bg-viz-status-good/10",
  warning: "text-viz-status-warning border-viz-status-warning/30 bg-viz-status-warning/10",
  serious: "text-viz-status-serious border-viz-status-serious/30 bg-viz-status-serious/10",
  critical: "text-viz-status-critical border-viz-status-critical/30 bg-viz-status-critical/10",
};

export function StatusBadge({ label, status }: { label: string; status?: Status }) {
  if (!status) {
    return (
      <span className="inline-flex items-center rounded-pill border border-border px-2 py-0.5 text-xs text-content-secondary">
        {label}
      </span>
    );
  }
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-pill border px-2 py-0.5 text-xs font-medium", CLASS[status])}>
      <span aria-hidden="true">{GLYPH[status]}</span>
      {label}
    </span>
  );
}
