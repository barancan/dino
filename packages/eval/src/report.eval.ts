/**
 * The package's own `pnpm eval` entrypoint (`package.json`'s `"eval"` script runs
 * `vitest run --reporter=verbose --silent=false report.eval`) — an OFFLINE
 * demonstration of the full pipeline (classify -> curve -> threshold -> report) over
 * the synthetic library fixture and a fake Jev transport, never real Jev. `@dino/eval`
 * has no key and runs nothing live; the real run lives in `examples/pantry/evals`,
 * gated exactly like `classify.live.test.ts`.
 *
 * This file exists so `pnpm --filter @dino/eval eval` prints something meaningful
 * instead of matching zero test files, and so the report pipeline is exercised
 * end-to-end at least once outside its unit tests.
 */
import { describe, expect, it } from "vitest";
import { runClassificationEval, type LabeledUtterance } from "./classify";
import { bucketize, recommendThreshold } from "./curve";
import { renderReport } from "./report";
import { buildLibDino, type LibIntent } from "./fixtures";
import { createFakeTypesafeFetch } from "./fakeTransport";

function answer(mode: LibIntent, modeConf: number, rung: "text" | "card" | "takeover", rungConf: number) {
  const other: LibIntent = mode === "FIND" ? "BORROW" : "FIND";
  return {
    mode: { choice: mode, probabilities: { [mode]: modeConf, [other]: 1 - modeConf }, confidence: modeConf },
    rung: { choice: rung, probabilities: { [rung]: rungConf, text: rung === "text" ? rungConf : 1 - rungConf }, confidence: rungConf },
    continuity: { choice: "extend", probabilities: { extend: 1 }, confidence: 1 },
    scope: { choice: "catalog", probabilities: { catalog: 0.9, none: 0.1 }, confidence: 0.9 },
  };
}

const DEMO_CORPUS: LabeledUtterance<LibIntent>[] = [
  { id: "1", text: "is Dune on the shelf", mode: "FIND", rung: "text" },
  { id: "2", text: "where is the dictionary", mode: "FIND", rung: "text" },
  { id: "3", text: "borrow Dune for me", mode: "BORROW", rung: "takeover" },
  { id: "4", text: "check out the dictionary", mode: "BORROW", rung: "takeover" },
];

describe("offline report demo (synthetic library fixture, fake transport)", () => {
  it("runs the corpus through dino.resolve(), buckets the mode curve, and renders a report", async () => {
    const classifierFetch = createFakeTypesafeFetch([
      answer("FIND", 0.95, "text", 0.9),
      answer("FIND", 0.92, "text", 0.88),
      answer("BORROW", 0.91, "takeover", 0.85),
      answer("BORROW", 0.3, "card", 0.4), // a wrong, low-confidence call on purpose
    ]);
    const dino = buildLibDino(classifierFetch);

    const result = await runClassificationEval(dino, DEMO_CORPUS, { callCap: 300 });
    const modeBuckets = bucketize(result.modeSamples, [0, 0.5, 0.9, 1.0]);
    const modeRecommendation = recommendThreshold(result.modeSamples, { targetAccuracy: 0.85, minN: 2 });

    const report = renderReport({
      generatedAt: new Date().toISOString(),
      n: result.n,
      modelVersion: "jev-1.13.0 (fake transport — offline demo, not a real curve)",
      sections: [{ title: "mode", buckets: modeBuckets, recommendation: modeRecommendation }],
      scopeDistribution: result.scopeDistribution,
      latency: result.latency,
      notes: ["This is the OFFLINE package demo — see examples/pantry/evals/report.md for the real Jev run."],
    });

    console.log("\n" + report + "\n");

    expect(result.n).toBe(4);
    expect(result.failures).toBe(0);
    expect(report).toContain("# Confidence-vs-accuracy report");
  });
});
