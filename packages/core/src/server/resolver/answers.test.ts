import { describe, expect, it } from "vitest";
import { defineIntents } from "../../contracts/intent";
import { DEFAULT_THRESHOLDS } from "./thresholds";
import { parseIntentAnswers } from "./answers";
import { ResponseValidationError } from "./errors";

const intents = defineIntents({
  FIND: "Find whether a specific item exists.",
  PLAN: "Decide what to cook from what is on hand.",
  RESTOCK: "Track what is running low.",
});

const ok = {
  mode: { choice: "FIND", probabilities: { FIND: 0.9, PLAN: 0.1 }, confidence: 0.9 },
  rung: { choice: "takeover", probabilities: { takeover: 0.8 }, confidence: 0.8 },
  continuity: { choice: "extend", probabilities: { extend: 0.9 }, confidence: 0.9 },
  scope: { choice: "pantry", probabilities: { pantry: 1 }, confidence: 1 },
};

describe("parseIntentAnswers", () => {
  it("parses a well-formed answer set", () => {
    const parsed = parseIntentAnswers(intents, ok, DEFAULT_THRESHOLDS);
    expect(parsed.mode.choice).toBe("FIND");
    expect(parsed.slots).toEqual({});
  });

  it("rejects a mode choice outside the developer's taxonomy", () => {
    expect(() => parseIntentAnswers(intents, { ...ok, mode: { ...ok.mode, choice: "NOPE" } }, DEFAULT_THRESHOLDS)).toThrow(
      ResponseValidationError,
    );
  });

  it("nulls out a slot below the confidence threshold", () => {
    const parsed = parseIntentAnswers(
      intents,
      { ...ok, slot_target: { choice: "RecordList", probabilities: { RecordList: 0.4 }, confidence: 0.4 } },
      DEFAULT_THRESHOLDS,
    );
    expect(parsed.slots.target).toBeNull();
  });

  it("surfaces a confident, non-sentinel slot", () => {
    const parsed = parseIntentAnswers(
      intents,
      { ...ok, slot_target: { choice: "RecordList", probabilities: { RecordList: 0.9 }, confidence: 0.9 } },
      DEFAULT_THRESHOLDS,
    );
    expect(parsed.slots.target).toBe("RecordList");
  });

  it("rejects a non-object answers payload", () => {
    expect(() => parseIntentAnswers(intents, null, DEFAULT_THRESHOLDS)).toThrow(ResponseValidationError);
  });
});
