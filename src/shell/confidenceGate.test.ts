import { describe, expect, it } from "vitest";
import type { IntentFailure, IntentResult } from "@/contracts/intent";
import { gate } from "./confidenceGate";

function intent(overrides: Partial<IntentResult> = {}): IntentResult {
  return {
    mode: { choice: "MONITOR", probabilities: { MONITOR: 0.9 }, confidence: 0.9 },
    rung: { choice: "card", probabilities: { card: 0.8 }, confidence: 0.8 },
    continuity: { choice: "extend", probabilities: { extend: 0.9 }, confidence: 0.9 },
    scope: { choice: "linear", probabilities: { linear: 1 }, confidence: 1 },
    slots: {},
    latencyMs: 10,
    modelVersion: "jev-1.13.0",
    ...overrides,
  };
}

describe("gate", () => {
  it("high mode confidence takes the canvas", () => {
    const result = gate(intent({ mode: { choice: "MONITOR", probabilities: { MONITOR: 0.9 }, confidence: 0.9 } }));
    expect(result).toEqual({ kind: "result", result: { primary: "take", runnerUp: null } });
  });

  it("medium confidence offers, never auto-applies", () => {
    const result = gate(intent({ mode: { choice: "MONITOR", probabilities: { MONITOR: 0.6 }, confidence: 0.6 } }));
    expect(result.kind === "result" && result.result.primary).toBe("offer");
  });

  it("low confidence stays on text", () => {
    const result = gate(intent({ mode: { choice: "MONITOR", probabilities: { MONITOR: 0.3 }, confidence: 0.3 } }));
    expect(result.kind === "result" && result.result.primary).toBe("text");
  });

  it("rung=text stays on text regardless of how confident mode is", () => {
    const result = gate(
      intent({
        mode: { choice: "MONITOR", probabilities: { MONITOR: 0.95 }, confidence: 0.95 },
        rung: { choice: "text", probabilities: { text: 0.9 }, confidence: 0.9 },
      }),
    );
    expect(result.kind === "result" && result.result.primary).toBe("text");
  });

  it("surfaces a strong (>0.25) runner-up mode alongside the primary decision", () => {
    const result = gate(
      intent({ mode: { choice: "MONITOR", probabilities: { MONITOR: 0.5, INVESTIGATE: 0.3, LOCATE: 0.2 }, confidence: 0.5 } }),
    );
    expect(result.kind === "result" && result.result.runnerUp).toEqual({ mode: "INVESTIGATE", confidence: 0.3 });
  });

  it("does not surface a weak (<=0.25) runner-up", () => {
    const result = gate(
      intent({ mode: { choice: "MONITOR", probabilities: { MONITOR: 0.7, INVESTIGATE: 0.2, LOCATE: 0.1 }, confidence: 0.7 } }),
    );
    expect(result.kind === "result" && result.result.runnerUp).toBeNull();
  });

  it("passes an IntentFailure through untouched, as a distinct Gate kind", () => {
    const failure: IntentFailure = { failed: true, reason: "not_configured", latencyMs: 5 };
    expect(gate(failure)).toEqual({ kind: "failure", failure });
  });
});
