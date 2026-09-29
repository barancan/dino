import type { AttentionItem } from "@/contracts/pack";
import type { MetricTileProps } from "@/ui/primitives/MetricTile";

/**
 * "Where things stand" — the cold start's second zone. Deliberately built
 * from the SAME deterministic `AttentionItem[]` the queue already has,
 * rather than a second data pass: every number here is a count over rules
 * that already fired, nothing inferred, nothing a model touched.
 *
 * A denser status rollup (cycle velocity, review latency) is real future
 * work — this is the honest version buildable from what B's attention core
 * already computes, not a placeholder pretending to be more.
 */
export function statusRollupProps(idPrefix: string, items: readonly AttentionItem[]): MetricTileProps[] {
  const stale = items.filter((i) => i.rules.includes("stale_in_progress") || i.rules.includes("stale_in_review")).length;
  const dueSoon = items.filter((i) => i.rules.includes("due_soon_no_activity")).length;
  const blocking = items.filter((i) => i.rules.includes("blocking_others")).length;

  return [
    { id: `${idPrefix}-needs-you`, label: "Needs you", value: items.length, status: items.length > 0 ? "warning" : "good" },
    { id: `${idPrefix}-stale`, label: "Stale", value: stale, status: stale > 0 ? "serious" : "good" },
    { id: `${idPrefix}-due-soon`, label: "Due soon", value: dueSoon, status: dueSoon > 0 ? "serious" : "good" },
    { id: `${idPrefix}-blocking`, label: "Blocking others", value: blocking, status: blocking > 0 ? "warning" : "good" },
  ];
}
