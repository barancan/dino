import { describe, expect, it } from "vitest";
import type { IntentFailure, IntentResult } from "../contracts/intent";
import { DEFAULT_ESCALATION, gate } from "./confidenceGate";

type Intent = "FIND" | "PLAN" | "RESTOCK";

function intent(overrides: Partial<IntentResult<Intent>> = {}): IntentResult<Intent> {
  return {
    mode: { choice: "PLAN", probabilities: { PLAN: 0.9 }, confidence: 0.9 },
    rung: { choice: "card", probabilities: { card: 0.8 }, confidence: 0.8 },
    continuity: { choice: "extend", probabilities: { extend: 0.9 }, confidence: 0.9 },
    scope: { choice: "pantry", probabilities: { pantry: 1 }, confidence: 1 },
    slots: {},
    latencyMs: 10,
    modelVersion: "jev-1.13.0",
    ...overrides,
  };
}

describe("gate: bands on rung.confidence against principles.escalation", () => {
  it("rung confidence >= takeoverMinConfidence takes the canvas", () => {
    const result = gate(intent({ rung: { choice: "takeover", probabilities: { takeover: 0.9 }, confidence: 0.9 } }));
    expect(result).toEqual({ kind: "result", result: { primary: "take", runnerUp: null } });
  });

  it("rung confidence in the offer band offers, never auto-applies", () => {
    const result = gate(intent({ rung: { choice: "takeover", probabilities: { takeover: 0.6 }, confidence: 0.6 } }));
    expect(result.kind === "result" && result.result.primary).toBe("offer");
  });

  it("rung confidence below offerMinConfidence stays on text — confidence can only suppress", () => {
    const result = gate(intent({ rung: { choice: "takeover", probabilities: { takeover: 0.3 }, confidence: 0.3 } }));
    expect(result.kind === "result" && result.result.primary).toBe("text");
  });

  it("a classified card rung is banded the same way as takeover — the band is about confidence, not which non-text rung", () => {
    const take = gate(intent({ rung: { choice: "card", probabilities: { card: 0.85 }, confidence: 0.85 } }));
    expect(take.kind === "result" && take.result.primary).toBe("take");
    const text = gate(intent({ rung: { choice: "card", probabilities: { card: 0.1 }, confidence: 0.1 } }));
    expect(text.kind === "result" && text.result.primary).toBe("text");
  });

  it("rung=text stays on text regardless of how confident rung itself is classified", () => {
    const result = gate(
      intent({
        rung: { choice: "text", probabilities: { text: 0.95 }, confidence: 0.95 },
      }),
    );
    expect(result.kind === "result" && result.result.primary).toBe("text");
  });

  it("respects a custom principles.escalation instead of the module default", () => {
    const strict = { takeoverMinConfidence: 0.95, offerMinConfidence: 0.8 };
    const result = gate(intent({ rung: { choice: "takeover", probabilities: { takeover: 0.85 }, confidence: 0.85 } }), strict);
    // 0.85 is below this custom takeoverMinConfidence but above offerMinConfidence.
    expect(result.kind === "result" && result.result.primary).toBe("offer");
  });

  it("defaults to DEFAULT_ESCALATION when no escalation policy is passed", () => {
    const result = gate(intent({ rung: { choice: "takeover", probabilities: { takeover: DEFAULT_ESCALATION.takeoverMinConfidence }, confidence: DEFAULT_ESCALATION.takeoverMinConfidence } }));
    expect(result.kind === "result" && result.result.primary).toBe("take");
  });

  it("surfaces a strong (>0.25) runner-up mode alongside the primary decision", () => {
    const result = gate(
      intent({ mode: { choice: "PLAN", probabilities: { PLAN: 0.5, RESTOCK: 0.3, FIND: 0.2 }, confidence: 0.5 } }),
    );
    expect(result.kind === "result" && result.result.runnerUp).toEqual({ mode: "RESTOCK", confidence: 0.3 });
  });

  it("does not surface a weak (<=0.25) runner-up", () => {
    const result = gate(
      intent({ mode: { choice: "PLAN", probabilities: { PLAN: 0.7, RESTOCK: 0.2, FIND: 0.1 }, confidence: 0.7 } }),
    );
    expect(result.kind === "result" && result.result.runnerUp).toBeNull();
  });

  it("passes an IntentFailure through untouched, as a distinct Gate kind", () => {
    const failure: IntentFailure = { failed: true, reason: "not_configured", latencyMs: 5 };
    expect(gate(failure)).toEqual({ kind: "failure", failure });
  });
});
