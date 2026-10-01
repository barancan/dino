import { describe, expect, it } from "vitest";
import { bucketize, recommendThreshold, formatBucketTable, type LabeledPrediction } from "./curve";

/**
 * Shaped exactly like the vendor's own most honest result (`Docs/02-research.md` § 2):
 * 60 SEC filings -> 75 SIC groups, 39/60 (65%) top-1 overall, 27/30 (90%) above 0.9
 * confidence, 12/30 (40%) below. This is the curve shape `@dino/eval`'s machinery has
 * to recover correctly before it is ever pointed at real Jev output.
 */
function vendorShapedCurve(): LabeledPrediction[] {
  const samples: LabeledPrediction[] = [];
  // 30 items at/above 0.9 confidence, 27 correct (90%).
  for (let i = 0; i < 30; i++) samples.push({ confidence: 0.9 + (i % 10) * 0.01, correct: i < 27 });
  // 30 items below 0.9, spread 0.3–0.89, 12 correct (40%).
  for (let i = 0; i < 30; i++) samples.push({ confidence: 0.3 + (i % 30) * 0.02, correct: i < 12 });
  return samples;
}

describe("bucketize", () => {
  it("recovers the vendor's 90%/40% split across the 0.9 cliff", () => {
    const samples = vendorShapedCurve();
    const buckets = bucketize(samples, [0, 0.9, 1.0]);
    expect(buckets).toHaveLength(2);
    expect(buckets[0]!.n).toBe(30);
    expect(buckets[0]!.accuracy).toBeCloseTo(0.4, 5);
    expect(buckets[1]!.n).toBe(30);
    expect(buckets[1]!.accuracy).toBeCloseTo(0.9, 5);
  });

  it("overall accuracy across both buckets matches the vendor's 65% top-1", () => {
    const samples = vendorShapedCurve();
    const correct = samples.filter((s) => s.correct).length;
    expect(correct / samples.length).toBeCloseTo(39 / 60, 5);
  });

  it("marks an empty bucket's accuracy null, never a misleading 0", () => {
    const buckets = bucketize([{ confidence: 0.95, correct: true }], [0, 0.5, 1.0]);
    expect(buckets[0]!.n).toBe(0);
    expect(buckets[0]!.accuracy).toBeNull();
  });

  it("the last bucket is inclusive of its upper edge (confidence 1.0 lands somewhere)", () => {
    const buckets = bucketize([{ confidence: 1.0, correct: true }], [0, 0.5, 1.0]);
    expect(buckets[1]!.n).toBe(1);
  });

  it("formatBucketTable renders a markdown table with one row per bucket", () => {
    const buckets = bucketize(vendorShapedCurve(), [0, 0.9, 1.0]);
    const table = formatBucketTable(buckets);
    expect(table).toContain("| range | n | correct | accuracy |");
    // header (2 lines: title row + separator row) + one row per bucket.
    expect(table.split("\n")).toHaveLength(2 + buckets.length);
  });
});

describe("recommendThreshold", () => {
  it("recommends 0.9 on the vendor-shaped curve at a 85% target", () => {
    const rec = recommendThreshold(vendorShapedCurve(), { targetAccuracy: 0.85, minN: 10 });
    expect(rec.threshold).toBe(0.9);
    expect(rec.aboveAccuracy).toBeCloseTo(0.9, 5);
    expect(rec.aboveN).toBe(30);
    expect(rec.belowAccuracy).toBeCloseTo(0.4, 5);
  });

  it("is honest when nothing clears the bar: flags the best candidate instead of pretending to pass", () => {
    const allLow: LabeledPrediction[] = Array.from({ length: 20 }, (_, i) => ({ confidence: 0.3, correct: i < 10 }));
    const rec = recommendThreshold(allLow, { targetAccuracy: 0.95, minN: 5, candidates: [0.3, 0.5] });
    expect(rec.rationale).toMatch(/no scanned threshold cleared/);
    expect(rec.aboveAccuracy).toBeCloseTo(0.5, 5);
  });

  it("refuses a threshold backed by too few samples even if accuracy at that cut is perfect", () => {
    const samples: LabeledPrediction[] = [
      { confidence: 0.95, correct: true },
      { confidence: 0.95, correct: true },
      ...Array.from({ length: 20 }, (): LabeledPrediction => ({ confidence: 0.3, correct: false })),
    ];
    const rec = recommendThreshold(samples, { targetAccuracy: 0.85, minN: 10 });
    // 2 samples at 0.95 is a 100%-accurate but under-powered slice — must not be chosen.
    expect(rec.threshold).not.toBe(0.95);
  });

  it("returns threshold null with zero coverage when every confidence is 0", () => {
    const samples: LabeledPrediction[] = Array.from({ length: 10 }, () => ({ confidence: 0, correct: false }));
    const rec = recommendThreshold(samples, { candidates: [0.5, 0.9] });
    expect(rec.threshold).toBeNull();
  });
});
