import { describe, expect, it } from "vitest";
import { bucketize, recommendThreshold } from "./curve";
import { renderReport } from "./report";

describe("renderReport", () => {
  it("renders a markdown report with a curve section, escalation recommendation, scope table and latency line", () => {
    const samples = [
      ...Array.from({ length: 27 }, () => ({ confidence: 0.95, correct: true })),
      ...Array.from({ length: 3 }, () => ({ confidence: 0.95, correct: false })),
      ...Array.from({ length: 12 }, () => ({ confidence: 0.4, correct: true })),
      ...Array.from({ length: 18 }, () => ({ confidence: 0.4, correct: false })),
    ];
    const buckets = bucketize(samples, [0, 0.9, 1.0]);
    // Only 0.9 as a candidate: this test exercises renderReport's FORMATTING, not the
    // threshold-scanning algorithm itself (curve.test.ts owns that).
    const recommendation = recommendThreshold(samples, { targetAccuracy: 0.85, minN: 10, candidates: [0.9] });

    const markdown = renderReport({
      generatedAt: "2026-10-01T00:00:00Z",
      n: 60,
      modelVersion: "jev-1.13.0",
      sections: [{ title: "mode", buckets, recommendation }],
      escalation: { takeoverMinConfidence: 0.9, offerMinConfidence: 0.6, evidence: "mode curve clears 90% above 0.9 confidence" },
      scopeDistribution: { pantry: 40, recipes: 15, none: 5 },
      latency: { p50: 288, p95: 350 },
      notes: ["T3 is always zero this milestone."],
    });

    expect(markdown).toContain("# Confidence-vs-accuracy report");
    expect(markdown).toContain("## mode");
    expect(markdown).toContain("Recommended threshold: **0.9**");
    expect(markdown).toContain("## Recommended `DEFAULT_ESCALATION`");
    expect(markdown).toContain("takeoverMinConfidence: 0.9");
    expect(markdown).toContain("## Scope distribution");
    expect(markdown).toContain("| pantry | 40 |");
    expect(markdown).toContain("## Latency");
    expect(markdown).toContain("p50=288ms p95=350ms");
    expect(markdown).toContain("## Notes");
    expect(markdown).toContain("T3 is always zero this milestone.");
  });

  it("omits the escalation section when none is given, and still renders without notes", () => {
    const buckets = bucketize([{ confidence: 0.5, correct: true }], [0, 1.0]);
    const recommendation = recommendThreshold([{ confidence: 0.5, correct: true }]);
    const markdown = renderReport({
      generatedAt: "2026-10-01T00:00:00Z",
      n: 1,
      modelVersion: "jev-1.13.0",
      sections: [{ title: "rung", buckets, recommendation }],
      scopeDistribution: {},
      latency: { p50: 0, p95: 0 },
    });
    expect(markdown).not.toContain("DEFAULT_ESCALATION");
    expect(markdown).not.toContain("## Notes");
  });
});
