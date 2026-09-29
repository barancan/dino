import { describe, expect, it } from "vitest";
import type { ComponentSpec } from "@/contracts/component";
import type { SystemOneCaller } from "@/resolver";
import { selectTierOne } from "./tierOne";
import { z } from "zod";

function spec(type: string): ComponentSpec {
  return {
    type,
    tier: 1,
    description: `fixture ${type}`,
    modes: ["MONITOR"],
    propsSchema: z.object({}),
    render: () => null,
  };
}

describe("selectTierOne", () => {
  const candidates = [spec("DeltaList"), spec("RecordList"), spec("MetricTile")];

  it("returns the winning type, its confidence, and a strong runner-up (>0.25)", async () => {
    const caller: SystemOneCaller = async () => ({
      model: "jev-1.13.0",
      usage: { input_tokens: 1, output_tokens: 1 },
      answers: {
        component: {
          type: "choice",
          choice: "DeltaList",
          confidence: 0.6,
          probabilities: { DeltaList: 0.6, RecordList: 0.3, MetricTile: 0.1 },
        },
      },
    });

    const result = await selectTierOne("what changed", candidates, caller, "jev-1.13.0");
    expect(result).toEqual({
      type: "DeltaList",
      confidence: 0.6,
      runnerUp: { type: "RecordList", confidence: 0.3 },
    });
  });

  it("omits the runner-up when nothing else clears the 0.25 threshold", async () => {
    const caller: SystemOneCaller = async () => ({
      model: "jev-1.13.0",
      usage: { input_tokens: 1, output_tokens: 1 },
      answers: {
        component: {
          type: "choice",
          choice: "DeltaList",
          confidence: 0.9,
          probabilities: { DeltaList: 0.9, RecordList: 0.06, MetricTile: 0.04 },
        },
      },
    });

    const result = await selectTierOne("what changed", candidates, caller, "jev-1.13.0");
    expect(result?.runnerUp).toBeNull();
  });

  it("returns null, never throws, when the resolver call fails", async () => {
    const caller: SystemOneCaller = async () => {
      throw new Error("rate limited");
    };
    await expect(selectTierOne("what changed", candidates, caller, "jev-1.13.0")).resolves.toBeNull();
  });

  it("returns null with no candidates, never calling the resolver", async () => {
    let called = false;
    const caller: SystemOneCaller = async () => {
      called = true;
      throw new Error("should not be called");
    };
    const result = await selectTierOne("what changed", [], caller, "jev-1.13.0");
    expect(result).toBeNull();
    expect(called).toBe(false);
  });
});
