/**
 * The confidence-vs-accuracy curve — the product, not an accuracy number
 * (`Docs/02-research.md` § 2; `Docs/06-runtime-design.md`'s M5 row). The vendor's own
 * most honest result, which this module's tests are shaped against:
 *
 *   60 SEC 10-K filings -> 75 SIC industry groups, one Choice:
 *   39/60 (65%) top-1. Above 0.9 confidence: 27/30 (90%). Below: 12/30 (40%).
 *
 * "The value is in the confidence signal, not the label." A flat 65% number throws
 * that away; a curve lets a product decide "when do we trust this enough to act."
 */

/** One classified item with a ground-truth label to grade it against. */
export interface LabeledPrediction {
  confidence: number;
  correct: boolean;
}

export interface Bucket {
  /** `[lo, hi)` except the last bucket, which is `[lo, hi]`. */
  lo: number;
  hi: number;
  n: number;
  correct: number;
  /** `correct / n`, or `null` when the bucket is empty — never a misleading 0. */
  accuracy: number | null;
}

/** Deciles by default — fine enough to see a 0.9+ cliff, coarse enough that a
 *  few-hundred-item corpus doesn't leave every bucket empty. */
export const DEFAULT_BUCKET_EDGES: readonly number[] = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0];

export function bucketize(samples: readonly LabeledPrediction[], edges: readonly number[] = DEFAULT_BUCKET_EDGES): Bucket[] {
  if (edges.length < 2) throw new Error("bucketize: edges needs at least two values");
  const sorted = [...edges].sort((a, b) => a - b);
  const buckets: Bucket[] = sorted.slice(0, -1).map((lo, i) => ({ lo, hi: sorted[i + 1]!, n: 0, correct: 0, accuracy: null }));

  for (const sample of samples) {
    const idx = buckets.findIndex((b, i) => {
      const isLast = i === buckets.length - 1;
      return sample.confidence >= b.lo && (isLast ? sample.confidence <= b.hi : sample.confidence < b.hi);
    });
    // Out-of-range confidence (should never happen for a [0,1]-bounded score) is
    // dropped rather than silently misfiled into an adjacent bucket.
    if (idx === -1) continue;
    const bucket = buckets[idx]!;
    bucket.n += 1;
    if (sample.correct) bucket.correct += 1;
  }

  for (const bucket of buckets) bucket.accuracy = bucket.n > 0 ? bucket.correct / bucket.n : null;
  return buckets;
}

export interface ThresholdRecommendation {
  /** `null` means no threshold in the scanned range both met `targetAccuracy` and
   *  `minN` — the honest answer when the corpus doesn't support a confident cut. */
  threshold: number | null;
  rationale: string;
  /** Evidence backing the recommendation (or its absence). */
  aboveAccuracy: number | null;
  aboveN: number;
  belowAccuracy: number | null;
  belowN: number;
  n: number;
}

export interface RecommendThresholdOptions {
  /** Minimum accuracy the "confident enough to act" slice must clear. */
  targetAccuracy?: number;
  /** Minimum sample count at or above the chosen threshold — a threshold backed
   *  by three items is not evidence, no matter how clean it looks. */
  minN?: number;
  /** Candidate thresholds to scan, low to high. */
  candidates?: readonly number[];
}

const DEFAULT_CANDIDATES = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95];

function accuracyAtOrAbove(samples: readonly LabeledPrediction[], t: number): { accuracy: number | null; n: number } {
  const slice = samples.filter((s) => s.confidence >= t);
  return { accuracy: slice.length > 0 ? slice.filter((s) => s.correct).length / slice.length : null, n: slice.length };
}

/**
 * Scans `candidates` low to high and recommends the LOWEST threshold whose
 * at-or-above slice clears both `targetAccuracy` and `minN` — the most permissive
 * (highest-coverage) cut that still meets the bar, not the single most accurate one.
 * Falls back to the highest-accuracy candidate (flagged, not silently presented as a
 * pass) when nothing clears the bar, so the function always returns an honest read of
 * the data it was given rather than throwing.
 */
export function recommendThreshold(samples: readonly LabeledPrediction[], options: RecommendThresholdOptions = {}): ThresholdRecommendation {
  const targetAccuracy = options.targetAccuracy ?? 0.85;
  const minN = options.minN ?? Math.max(5, Math.round(samples.length * 0.05));
  const candidates = options.candidates ?? DEFAULT_CANDIDATES;

  let best: { t: number; accuracy: number; n: number } | null = null;
  for (const t of candidates) {
    const { accuracy, n } = accuracyAtOrAbove(samples, t);
    if (accuracy === null) continue;
    if (accuracy >= targetAccuracy && n >= minN) {
      const below = samples.filter((s) => s.confidence < t);
      return {
        threshold: t,
        rationale: `lowest scanned threshold (>= ${t}) whose slice clears ${(targetAccuracy * 100).toFixed(0)}% accuracy on n >= ${minN}`,
        aboveAccuracy: accuracy,
        aboveN: n,
        belowAccuracy: below.length > 0 ? below.filter((s) => s.correct).length / below.length : null,
        belowN: below.length,
        n: samples.length,
      };
    }
    if (!best || accuracy > best.accuracy) best = { t, accuracy, n };
  }

  if (!best) {
    return {
      threshold: null,
      rationale: "no candidate threshold had any samples at or above it — corpus too small or confidence always 0",
      aboveAccuracy: null,
      aboveN: 0,
      belowAccuracy: null,
      belowN: samples.length,
      n: samples.length,
    };
  }

  const below = samples.filter((s) => s.confidence < best!.t);
  return {
    threshold: best.t,
    rationale: `no scanned threshold cleared ${(targetAccuracy * 100).toFixed(0)}% accuracy at n >= ${minN} — reporting the highest-accuracy candidate (${(best.accuracy * 100).toFixed(0)}% at n=${best.n}) as a FLAGGED, not a passing, recommendation`,
    aboveAccuracy: best.accuracy,
    aboveN: best.n,
    belowAccuracy: below.length > 0 ? below.filter((s) => s.correct).length / below.length : null,
    belowN: below.length,
    n: samples.length,
  };
}

export function formatBucketTable(buckets: readonly Bucket[]): string {
  const header = "| range | n | correct | accuracy |\n|---|---|---|---|";
  const rows = buckets.map((b) => {
    const range = `${b.lo.toFixed(2)}–${b.hi.toFixed(2)}`;
    const acc = b.accuracy === null ? "—" : `${(b.accuracy * 100).toFixed(1)}%`;
    return `| ${range} | ${b.n} | ${b.correct} | ${acc} |`;
  });
  return [header, ...rows].join("\n");
}
