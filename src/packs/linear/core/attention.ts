import type { AttentionItem, AttentionRule, DataRecord } from "@/contracts/pack";
import type { LinearComment, LinearIssue } from "../schema";

/**
 * Deterministic attention core. Invariant 3 (`Docs/01-architecture.md`): no
 * model touches this, ever. Every number here is either an explicit relation
 * already present on the issue/comment, or a difference between two
 * timestamps — nothing is inferred.
 *
 * This module imports only plain types (contracts + the pack's own schema).
 * No React, no SDK, no storage client, per the deterministic-core invariant —
 * the adapter fetches and maps; this only computes.
 */

export interface AttentionThresholds {
  /** Days an issue may sit in a "started" (non-review) state before it's stale. */
  staleInProgressDays: number;
  /** Days an issue may sit in a review-shaped state before it's stale. */
  staleInReviewDays: number;
  /** An issue is "due soon" once its due date is within this many days. */
  dueSoonDays: number;
  /** ...and additionally counts only if there's been no activity for this long. */
  dueSoonInactivityDays: number;
}

export const DEFAULT_ATTENTION_THRESHOLDS: AttentionThresholds = {
  staleInProgressDays: 3,
  staleInReviewDays: 2,
  dueSoonDays: 2,
  dueSoonInactivityDays: 1,
};

interface RuleWeight {
  /** Score contributed the instant the rule fires. */
  base: number;
  /** Additional score per day the condition has been true, uncapped input. */
  perDay?: number;
  /** Ceiling on the perDay contribution alone. */
  cap?: number;
}

export type AttentionWeights = Record<AttentionRule, RuleWeight>;

export const DEFAULT_ATTENTION_WEIGHTS: AttentionWeights = {
  assigned: { base: 5 },
  mentioned: { base: 8 },
  review_requested: { base: 9 },
  blocking_others: { base: 12 },
  stale_in_progress: { base: 4, perDay: 1, cap: 20 },
  due_soon_no_activity: { base: 10, perDay: 2, cap: 16 },
  stale_in_review: { base: 6, perDay: 1.5, cap: 20 },
};

export interface ComputeAttentionOptions {
  viewerId: string;
  /** ISO timestamp treated as "now" — injected so this stays deterministic
   *  and testable, never `new Date()` reached for inside the function. */
  now: string;
  thresholds?: Partial<AttentionThresholds>;
  weights?: Partial<AttentionWeights>;
}

const OPEN_STATE_TYPES = new Set(["triage", "backlog", "unstarted", "started"]);
const REVIEW_NAME_PATTERN = /review/i;

function daysBetween(fromIso: string, toIso: string): number {
  const ms = new Date(toIso).getTime() - new Date(fromIso).getTime();
  return ms / (1000 * 60 * 60 * 24);
}

/** The start of the issue's *current* (still-open) state span, if status
 * history is available — falls back to `updatedAt` when it isn't, which the
 * spec explicitly allows ("where the API exposes it"). */
function currentSpanStart(issue: LinearIssue): string {
  const open = issue.stateHistory.find((s) => s.endedAt === null && s.stateId === issue.state.id);
  return open ? open.startedAt : issue.updatedAt;
}

function scoreFor(weight: RuleWeight, daysStale: number): number {
  if (!weight.perDay) return weight.base;
  const perDayContribution = Math.min(Math.max(daysStale, 0) * weight.perDay, weight.cap ?? Infinity);
  return weight.base + perDayContribution;
}

interface Accumulator {
  rules: Set<AttentionRule>;
  since: Partial<Record<AttentionRule, string>>;
  daysStale: Partial<Record<AttentionRule, number>>;
}

function fire(acc: Accumulator, rule: AttentionRule, since: string, daysStale = 0): void {
  acc.rules.add(rule);
  const existing = acc.since[rule];
  // Earliest occurrence wins — "since" is when the condition began, not its
  // most recent restatement.
  if (!existing || new Date(since).getTime() < new Date(existing).getTime()) {
    acc.since[rule] = since;
    acc.daysStale[rule] = daysStale;
  }
}

/**
 * @param issues Every Linear issue candidate for ranking (any state; closed
 *   issues are filtered internally so the caller doesn't have to pre-filter).
 * @param comments Comments to scan for @-mentions of the viewer.
 * @param issueRecords The already-mapped `DataRecord` for each issue, keyed by
 *   issue id — `AttentionItem.record` is a `DataRecord`, not a `LinearIssue`,
 *   so mapping happens once (in mapping.ts) and is threaded through here.
 */
export function computeAttention(
  issues: LinearIssue[],
  comments: LinearComment[],
  issueRecords: ReadonlyMap<string, DataRecord>,
  opts: ComputeAttentionOptions,
): AttentionItem[] {
  const thresholds = { ...DEFAULT_ATTENTION_THRESHOLDS, ...opts.thresholds };
  const weights = { ...DEFAULT_ATTENTION_WEIGHTS, ...opts.weights };
  const { viewerId, now } = opts;

  const issuesById = new Map(issues.map((i) => [i.id, i]));
  const acc = new Map<string, Accumulator>();

  function get(issueId: string): Accumulator {
    let a = acc.get(issueId);
    if (!a) {
      a = { rules: new Set(), since: {}, daysStale: {} };
      acc.set(issueId, a);
    }
    return a;
  }

  for (const issue of issues) {
    const isOpen = OPEN_STATE_TYPES.has(issue.state.type);
    const isMine = issue.assignee?.id === viewerId;
    const isReviewShaped = REVIEW_NAME_PATTERN.test(issue.state.name);

    if (isOpen && isMine) {
      const a = get(issue.id);
      fire(a, "assigned", issue.updatedAt);

      if (issue.state.type === "started" && isReviewShaped) {
        const since = currentSpanStart(issue);
        fire(a, "review_requested", since);
        const daysStale = daysBetween(since, now);
        if (daysStale >= thresholds.staleInReviewDays) {
          fire(a, "stale_in_review", since, daysStale);
        }
      } else if (issue.state.type === "started") {
        const since = currentSpanStart(issue);
        const daysStale = daysBetween(since, now);
        if (daysStale >= thresholds.staleInProgressDays) {
          fire(a, "stale_in_progress", since, daysStale);
        }
      }

      if (issue.dueDate) {
        const daysUntilDue = daysBetween(now, issue.dueDate);
        const daysInactive = daysBetween(issue.updatedAt, now);
        if (daysUntilDue <= thresholds.dueSoonDays && daysInactive >= thresholds.dueSoonInactivityDays) {
          fire(a, "due_soon_no_activity", issue.updatedAt, daysInactive);
        }
      }

      for (const relation of issue.relations) {
        if (relation.type !== "blocks") continue;
        const blocked = issuesById.get(relation.relatedIssueId);
        if (blocked && blocked.assignee && blocked.assignee.id !== viewerId) {
          fire(a, "blocking_others", issue.updatedAt);
        }
      }
    }
  }

  for (const comment of comments) {
    if (!comment.mentionedUserIds.includes(viewerId)) continue;
    if (!issueRecords.has(comment.issueId)) continue;
    const issue = issuesById.get(comment.issueId);
    if (issue && !OPEN_STATE_TYPES.has(issue.state.type)) continue;
    fire(get(comment.issueId), "mentioned", comment.createdAt);
  }

  const items: AttentionItem[] = [];
  for (const [issueId, a] of acc) {
    if (a.rules.size === 0) continue;
    const record = issueRecords.get(issueId);
    if (!record) continue;

    const rules = [...a.rules];
    const rank = rules.reduce(
      (sum, rule) => sum + scoreFor(weights[rule], a.daysStale[rule] ?? 0),
      0,
    );
    const since = rules
      .map((rule) => a.since[rule])
      .filter((s): s is string => Boolean(s))
      .reduce((earliest, s) => (new Date(s).getTime() < new Date(earliest).getTime() ? s : earliest));

    items.push({ record, rules, rank, since });
  }

  items.sort((x, y) => y.rank - x.rank);
  return items;
}
