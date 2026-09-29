import { describe, expect, it } from "vitest";
import { buildCurve, confusionPair, overallAccuracy, recommendThresholds, type ClassifiedItem } from "./confidence-curve";

/**
 * Self-tests the CURVE MATH against synthetic, hand-constructed
 * classifications — not a claim about Jev's real accuracy. No live
 * Typesafe key exists anywhere in this worktree yet (see
 * `evals/lib/credential-sources.ts` and `Docs/resolver.md`), so there is no
 * real accuracy data to test against; what's testable today is that the
 * bucketing, confusion-pair and threshold-recommendation logic is correct,
 * so it's trustworthy the moment a real corpus run produces real points.
 */
function item(over: Partial<ClassifiedItem> & Pick<ClassifiedItem, "confidence" | "correct">): ClassifiedItem {
  return { id: "x", goldMode: "LOCATE", predictedMode: over.correct ? "LOCATE" : "MONITOR", ...over };
}

describe("buildCurve", () => {
  it("buckets by confidence with the last bucket closed on both ends", () => {
    const items = [item({ confidence: 0.05, correct: true }), item({ confidence: 1.0, correct: true }), item({ confidence: 0.95, correct: false })];
    const buckets = buildCurve(items);
    expect(buckets[0]!.n).toBe(1); // [0, 0.2)
    const last = buckets[buckets.length - 1]!;
    expect(last.n).toBe(2); // [0.9, 1.0] inclusive of 1.0
    expect(last.accuracy).toBe(0.5);
  });

  it("reports accuracy as null, never 0, for an empty bucket", () => {
    const buckets = buildCurve([item({ confidence: 0.95, correct: true })]);
    const empty = buckets.find((b) => b.lower === 0.4);
    expect(empty?.n).toBe(0);
    expect(empty?.accuracy).toBeNull();
  });
});

describe("overallAccuracy", () => {
  it("is null on an empty set, not NaN or 0", () => {
    expect(overallAccuracy([])).toBeNull();
  });
});

describe("confusionPair", () => {
  it("counts only genuine cross-label confusion, not any wrong answer", () => {
    const items: ClassifiedItem[] = [
      { id: "1", goldMode: "INVESTIGATE", predictedMode: "COMPARE", confidence: 0.6, correct: false },
      { id: "2", goldMode: "COMPARE", predictedMode: "INVESTIGATE", confidence: 0.5, correct: false },
      { id: "3", goldMode: "INVESTIGATE", predictedMode: "DRAFT", confidence: 0.5, correct: false }, // wrong, but not THIS confusion
      { id: "4", goldMode: "INVESTIGATE", predictedMode: "INVESTIGATE", confidence: 0.9, correct: true },
    ];
    const report = confusionPair(items, "INVESTIGATE", "COMPARE");
    expect(report.n).toBe(4); // items 1, 2, 3, 4 all have gold in {INVESTIGATE, COMPARE}
    expect(report.confused).toBe(2); // only items 1 and 2 predicted the OTHER member of the pair
    expect(report.confusionRate).toBeCloseTo(2 / 4);
  });
});

describe("recommendThresholds", () => {
  it("recommends null bounds when there is no data", () => {
    const rec = recommendThresholds(buildCurve([]));
    expect(rec.high).toBeNull();
    expect(rec.low).toBeNull();
  });

  it("finds a high threshold where accuracy holds >=target for every bucket above it", () => {
    // Synthetic shape modeled on TypeSafe's own published result (Docs/02-research.md
    // §2): 90% accuracy above the boundary, 40% below, with no gap between the two
    // buckets so the recommendation is unambiguous.
    const items: ClassifiedItem[] = [
      ...Array.from({ length: 30 }, (_, i) => item({ confidence: 0.95, correct: i < 27 })), // 27/30 = 90%
      ...Array.from({ length: 30 }, (_, i) => item({ confidence: 0.3, correct: i < 12 })), // 12/30 = 40%
    ];
    const curve = buildCurve(items, [0, 0.4, 1.0]);
    const rec = recommendThresholds(curve, { highTarget: 0.85, lowCeiling: 0.5 });
    expect(rec.high).toBe(0.4); // confidence >= 0.4 -> 90% accurate
    expect(rec.low).toBe(0.4); // confidence < 0.4 -> 40% accurate
  });
});
