import { describe, expect, it } from "vitest";
import { runClassificationEval, type LabeledUtterance } from "./classify";
import { buildLibDino, type LibIntent } from "./fixtures";
import { createFakeTypesafeFetch } from "./fakeTransport";

function answer(mode: LibIntent, modeConf: number, rung: "text" | "card" | "takeover", rungConf: number, scope: string) {
  const other: LibIntent = mode === "FIND" ? "BORROW" : "FIND";
  return {
    mode: { choice: mode, probabilities: { [mode]: modeConf, [other]: 1 - modeConf }, confidence: modeConf },
    rung: { choice: rung, probabilities: { [rung]: rungConf, text: rung === "text" ? rungConf : 1 - rungConf }, confidence: rungConf },
    continuity: { choice: "extend", probabilities: { extend: 1 }, confidence: 1 },
    scope: { choice: scope, probabilities: { [scope]: 0.9, none: 0.1 }, confidence: 0.9 },
  };
}

describe("runClassificationEval", () => {
  const corpus: LabeledUtterance<LibIntent>[] = [
    { id: "1", text: "is Dune on the shelf", mode: "FIND", rung: "text", category: "clear" },
    { id: "2", text: "borrow Dune for me", mode: "BORROW", rung: "takeover", category: "clear" },
    { id: "3", text: "book", mode: "FIND", rung: "text", category: "ambiguous" },
  ];

  it("grades each item against its gold mode/rung and builds curve-ready samples", async () => {
    const classifierFetch = createFakeTypesafeFetch([
      answer("FIND", 0.95, "text", 0.9, "catalog"), // item 1: correct mode+rung
      answer("FIND", 0.6, "text", 0.55, "catalog"), // item 2: WRONG mode (gold BORROW), rung also wrong label shape but let's check below
      answer("BORROW", 0.4, "card", 0.3, "none"), // item 3: wrong mode, wrong rung
    ]);
    const dino = buildLibDino(classifierFetch);

    const result = await runClassificationEval(dino, corpus);

    expect(result.n).toBe(3);
    expect(result.failures).toBe(0);
    expect(result.samples[0]!.modeCorrect).toBe(true);
    expect(result.samples[0]!.rungCorrect).toBe(true);
    expect(result.samples[1]!.modeCorrect).toBe(false); // predicted FIND, gold BORROW
    expect(result.samples[2]!.modeCorrect).toBe(false); // predicted BORROW, gold FIND

    expect(result.modeSamples).toHaveLength(3);
    expect(result.rungSamples).toHaveLength(3);
    expect(result.scopeDistribution.catalog).toBe(2);
    expect(result.scopeDistribution.none).toBe(1);
    expect(result.latency.p50).toBeGreaterThanOrEqual(0);
  });

  it("respects callCap — never calls resolve() more times than the cap allows", async () => {
    const classifierFetch = createFakeTypesafeFetch([answer("FIND", 0.9, "text", 0.9, "catalog")]);
    const dino = buildLibDino(classifierFetch);
    const result = await runClassificationEval(dino, corpus, { callCap: 1 });
    expect(result.n).toBe(1);
    expect(result.samples).toHaveLength(1);
  });

  it("a resolver failure is recorded as a sample, not dropped, and excluded from the curve samples", async () => {
    const classifierFetch = createFakeTypesafeFetch([]); // starved — every call fails
    const dino = buildLibDino(classifierFetch);
    const result = await runClassificationEval(dino, corpus.slice(0, 1));
    expect(result.failures).toBe(1);
    expect(result.samples[0]!.failed).toBe(true);
    expect(result.modeSamples).toHaveLength(0);
  });
});
