import { describe, expect, it } from "vitest";
import { measureManipulationToPatch, measureResolutionLatency, percentile, unmeasurableStage } from "./latency";
import { UTTERANCE_CORPUS } from "../corpus/utterances";
import { createFixtureCredentialStore } from "@/resolver/credential-store.fixture";

describe("percentile", () => {
  it("returns null for an empty set", () => {
    expect(percentile([], 95)).toBeNull();
  });
  it("computes p50/p95 sensibly on a known set", () => {
    const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(percentile(values, 50)).toBe(5);
    expect(percentile(values, 95)).toBe(10);
  });
});

describe("measureManipulationToPatch (spec item 3: <50ms budget)", () => {
  it("real fastPath + real reducer stays well under the 50ms budget", () => {
    const result = measureManipulationToPatch(200);
    expect(result.n).toBe(200);
    expect(result.p95).not.toBeNull();
    expect(result.withinBudget).toBe(true);
    expect(result.p95!).toBeLessThan(50);
  });
});

describe("measureResolutionLatency", () => {
  it("reports null/not-measured, honestly, when no live credential exists (today's actual state)", async () => {
    const result = await measureResolutionLatency(UTTERANCE_CORPUS.slice(0, 3), {
      store: createFixtureCredentialStore(),
      label: "unconfigured",
      live: false,
    });
    expect(result.withinBudget).toBeNull();
    expect(result.note).toMatch(/no live typesafe credential/);
  });
});

describe("unmeasurableStage", () => {
  it("names what it's blocked on rather than fabricating a number", () => {
    const stage = unmeasurableStage("firstSkeleton", 1500, "composer (F) and shell (G)");
    expect(stage.p95).toBeNull();
    expect(stage.withinBudget).toBeNull();
    expect(stage.note).toContain("composer (F) and shell (G)");
  });
});
