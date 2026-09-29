import type { AttentionItem, AttentionRule } from "@/contracts/pack";
import type { RecordListProps, RecordListRecord } from "@/ui/primitives/RecordList";
import type { Status } from "@/ui/primitives/shared/StatusBadge";
import { formatRelativeTime } from "@/ui/lib/format";

/** Written for a person glancing at their queue, not for the model — this is
 *  shell presentation, not a `ComponentSpec.description`. */
export const ATTENTION_RULE_LABEL: Record<AttentionRule, string> = {
  assigned: "Assigned to you",
  mentioned: "Mentioned you",
  review_requested: "Review requested",
  blocking_others: "Blocking others",
  stale_in_progress: "Stale",
  due_soon_no_activity: "Due soon",
  stale_in_review: "Stale in review",
};

const RULE_STATUS: Record<AttentionRule, Status> = {
  assigned: "good",
  mentioned: "good",
  review_requested: "warning",
  blocking_others: "warning",
  stale_in_progress: "serious",
  due_soon_no_activity: "serious",
  stale_in_review: "serious",
};

/** The rule with the highest configured severity drives the row's overall
 *  badge tone when several fired — "stale" outranks "assigned" for urgency. */
const SEVERITY_ORDER: AttentionRule[] = [
  "stale_in_progress",
  "due_soon_no_activity",
  "stale_in_review",
  "blocking_others",
  "review_requested",
  "mentioned",
  "assigned",
];

export function attentionItemToRecord(item: AttentionItem, now: Date, changed = false): RecordListRecord {
  const rankedRules = [...item.rules].sort((a, b) => SEVERITY_ORDER.indexOf(a) - SEVERITY_ORDER.indexOf(b));
  const fields = item.record.fields;
  const state = typeof fields.stateName === "string" ? fields.stateName : undefined;
  return {
    id: item.record.id,
    primary: item.record.title,
    secondary: state,
    cells: { since: formatRelativeTime(item.since, now) },
    badges: rankedRules.map((rule) => ({ label: ATTENTION_RULE_LABEL[rule], status: RULE_STATUS[rule] })),
    ...(changed ? { changed: true } : {}),
  };
}

/**
 * `AttentionItem[]` -> `RecordListProps` for the ambient cold start's "what
 * needs you" zone. Pure and deterministic — every input here already passed
 * through B's deterministic attention core (invariant 3: no model touches
 * this ranking). `now` is always passed explicitly, never read ambiently
 * (same discipline every primitive follows, for export reproducibility —
 * ADR 0007).
 */
export function attentionListProps(
  id: string,
  items: readonly AttentionItem[],
  now: Date,
  changedIds: ReadonlySet<string> = new Set(),
): RecordListProps {
  return {
    id,
    caption: "What needs you",
    records: items.map((item) => attentionItemToRecord(item, now, changedIds.has(item.record.id))),
    columns: [{ key: "since", label: "Since", align: "end" }],
    emptyState: { title: "Nothing needs you right now", description: "New assignments, mentions and stale items will show up here." },
  };
}
