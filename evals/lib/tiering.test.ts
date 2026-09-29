import { describe, expect, it } from "vitest";
import type { SurfaceState } from "@/contracts/surface";
import { aggregateTierSplits, tierSplit } from "./tiering";

function state(components: SurfaceState["components"]): SurfaceState {
  return { id: "s", mode: "LOCATE", root: "root", components, data: {}, provenance: {}, revision: 0 };
}

describe("tierSplit", () => {
  it("counts real Tier 1 catalog components correctly", () => {
    const s = state({
      root: { id: "root", type: "Prose", props: { blocks: [] } }, // Tier 1
      a: { id: "a", type: "RecordList", props: {} }, // Tier 1
    });
    const split = tierSplit(s);
    expect(split.tier1).toBe(2);
    expect(split.tier3).toBe(0);
    expect(split.synthesisRate).toBe(0);
  });

  it("counts provisional components as Tier 3 regardless of catalog membership", () => {
    const s = state({
      root: { id: "root", type: "Prose", props: { blocks: [] } },
      synth: { id: "synth", type: "SomeInventedWidget", props: {}, provisional: true },
    });
    const split = tierSplit(s);
    expect(split.tier1).toBe(1);
    expect(split.tier3).toBe(1);
    expect(split.synthesisRate).toBeCloseTo(0.5);
  });

  it("counts a non-provisional, non-catalog type as unknown, not silently folded into a tier", () => {
    const s = state({ root: { id: "root", type: "TotallyMadeUp", props: {} } });
    const split = tierSplit(s);
    expect(split.unknown).toBe(1);
    expect(split.tier1 + split.tier2 + split.tier3).toBe(0);
  });

  it("reports null synthesisRate for an empty surface, never 0/0", () => {
    const split = tierSplit(state({}));
    expect(split.total).toBe(0);
    expect(split.synthesisRate).toBeNull();
  });
});

describe("aggregateTierSplits", () => {
  it("sums across sessions", () => {
    const agg = aggregateTierSplits([
      { tier1: 3, tier2: 1, tier3: 0, unknown: 0, total: 4, synthesisRate: 0 },
      { tier1: 1, tier2: 0, tier3: 1, unknown: 0, total: 2, synthesisRate: 0.5 },
    ]);
    expect(agg.tier1).toBe(4);
    expect(agg.tier3).toBe(1);
    expect(agg.total).toBe(6);
    expect(agg.synthesisRate).toBeCloseTo(1 / 6);
  });
});
