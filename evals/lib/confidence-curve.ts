import type { Mode } from "@/contracts/surface";
import { isIntentFailure } from "@/contracts/intent";
import type { CorpusRunResult } from "./resolver-harness";

/**
 * Spec item 1: "plot confidence against accuracy... Output the curve, not a
 * single number — the gate is the product. Recommend thresholds from it."
 *
 * TypeSafe's own most-honest published result (Docs/02-research.md §2, and
 * repeated in the task brief) is 65% top-1 on a 75-way taxonomy where the
 * high-confidence slice hit 90% and the low slice hit 40% — a big
 * accuracy-vs-confidence SPREAD, not a flat curve. That shape, for our own
 * taxonomy, is what this module exists to produce.
 */
export interface ClassifiedItem {
  id: string;
  goldMode: Mode;
  predictedMode: Mode;
  confidence: number;
  correct: boolean;
  confusablePair?: readonly [Mode, Mode];
}

/** Converts resolver-harness results into scoreable points. Failures are
 *  dropped from the curve itself (there is no confidence to bucket) but
 *  counted separately — `report.ts` surfaces the failure rate alongside the
 *  curve so a high "accuracy" number can never hide a low success rate. */
export function toClassifiedItems(results: readonly CorpusRunResult[]): ClassifiedItem[] {
  const items: ClassifiedItem[] = [];
  for (const r of results) {
    if (isIntentFailure(r.outcome)) continue;
    const mode = r.outcome.mode;
    items.push({
      id: r.item.id,
      goldMode: r.item.goldMode,
      predictedMode: mode.choice,
      confidence: mode.confidence,
      correct: mode.choice === r.item.goldMode,
      ...(r.item.confusablePair ? { confusablePair: r.item.confusablePair } : {}),
    });
  }
  return items;
}

export interface ConfidenceBucket {
  /** [lower, upper) except the final bucket, which is [lower, upper]. */
  lower: number;
  upper: number;
  n: number;
  correct: number;
  /** null when the bucket is empty — never coerced to 0, which would read as
   *  "0% accurate" rather than "no data". */
  accuracy: number | null;
}

const DEFAULT_EDGES = [0, 0.2, 0.4, 0.6, 0.8, 0.9, 1.0];

export function buildCurve(items: readonly ClassifiedItem[], edges: readonly number[] = DEFAULT_EDGES): ConfidenceBucket[] {
  const buckets: ConfidenceBucket[] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const lower = edges[i]!;
    const upper = edges[i + 1]!;
    const isLast = i === edges.length - 2;
    const inBucket = items.filter((it) => (isLast ? it.confidence >= lower && it.confidence <= upper : it.confidence >= lower && it.confidence < upper));
    const correct = inBucket.filter((it) => it.correct).length;
    buckets.push({ lower, upper, n: inBucket.length, correct, accuracy: inBucket.length > 0 ? correct / inBucket.length : null });
  }
  return buckets;
}

export function overallAccuracy(items: readonly ClassifiedItem[]): number | null {
  if (items.length === 0) return null;
  return items.filter((it) => it.correct).length / items.length;
}

/** Spec: "Track the INVESTIGATE/COMPARE confusion pair specifically." */
export interface ConfusionReport {
  pair: readonly [Mode, Mode];
  n: number;
  /** predicted === the OTHER member of the pair, i.e. a genuine confusion,
   *  not just any wrong answer. */
  confused: number;
  confusionRate: number | null;
}

export function confusionPair(items: readonly ClassifiedItem[], a: Mode, b: Mode): ConfusionReport {
  const relevant = items.filter((it) => it.goldMode === a || it.goldMode === b);
  const confused = relevant.filter(
    (it) => (it.goldMode === a && it.predictedMode === b) || (it.goldMode === b && it.predictedMode === a),
  ).length;
  return { pair: [a, b], n: relevant.length, confused, confusionRate: relevant.length > 0 ? confused / relevant.length : null };
}

/**
 * Threshold recommendation. Mirrors the concept doc's ladder: "High
 * confidence takes the canvas; medium offers it; low answers in text."
 *
 * `high`: the smallest bucket lower-edge at or above which empirical
 * accuracy stays >= `highTarget` for every bucket from there up.
 * `low`: the largest bucket upper-edge at or below which accuracy stays
 * < `lowCeiling` for every bucket up to there.
 * Returns null for a bound the curve's data doesn't support (e.g. every
 * bucket is empty) rather than guessing — a threshold recommended from zero
 * evidence is worse than no recommendation.
 */
export interface ThresholdRecommendation {
  high: number | null;
  low: number | null;
  rationale: string;
}

export function recommendThresholds(
  buckets: readonly ConfidenceBucket[],
  opts: { highTarget?: number; lowCeiling?: number } = {},
): ThresholdRecommendation {
  const highTarget = opts.highTarget ?? 0.85;
  const lowCeiling = opts.lowCeiling ?? 0.5;
  const withData = buckets.filter((b) => b.accuracy !== null);
  if (withData.length === 0) {
    return { high: null, low: null, rationale: "no scored items — curve has no data to recommend from" };
  }

  // HIGH: walk down from the top bucket. Keep extending the boundary through
  // every bucket that either has no data (nothing to contradict it) or meets
  // `highTarget`; stop at the first data-bearing bucket that falls short.
  // `high` ends up the lower edge of the lowest bucket still included.
  let high: number | null = null;
  for (let i = buckets.length - 1; i >= 0; i--) {
    const b = buckets[i]!;
    if (b.accuracy !== null && b.accuracy < highTarget) break;
    high = b.lower;
  }
  if (high !== null && !buckets.some((b) => b.lower >= high! && b.accuracy !== null)) high = null;

  // LOW: the mirror image, walking up from the bottom.
  let low: number | null = null;
  for (let i = 0; i < buckets.length; i++) {
    const b = buckets[i]!;
    if (b.accuracy !== null && b.accuracy >= lowCeiling) break;
    low = b.upper;
  }
  if (low !== null && !buckets.some((b) => b.upper <= low! && b.accuracy !== null)) low = null;

  const rationale =
    high !== null && low !== null
      ? `accuracy>=${highTarget} holds for every scored bucket at confidence>=${high}; accuracy<${lowCeiling} holds for every scored bucket at confidence<${low}`
      : "curve doesn't cleanly support one or both bounds at the requested targets — see buckets";
  return { high, low, rationale };
}
