import { describe, expect, it } from "vitest";
import { parseIntentAnswers } from "./answers";
import { ResponseValidationError } from "./errors";
import { DEFAULT_THRESHOLDS } from "./thresholds";
import successResponse from "./fixtures/success-response.json";
import malformedResponse from "./fixtures/malformed-response.json";

describe("parseIntentAnswers", () => {
  it("parses a well-formed recorded response into IntentResult fields", () => {
    const parsed = parseIntentAnswers(successResponse.answers, DEFAULT_THRESHOLDS);
    expect(parsed.mode.choice).toBe("INVESTIGATE");
    expect(parsed.rung.choice).toBe("card");
    expect(parsed.continuity.choice).toBe("extend");
    expect(parsed.scope.choice).toBe("linear");
    expect(parsed.slots.target).toBe("Timeline");
  });

  it("omits the target slot key entirely when no slot_target question was asked", () => {
    const { slot_target: _drop, ...answersWithoutSlot } = successResponse.answers;
    const parsed = parseIntentAnswers(answersWithoutSlot, DEFAULT_THRESHOLDS);
    expect(parsed.slots).toEqual({});
  });

  it("nulls a slot answer below the configured confidence threshold instead of surfacing a guess", () => {
    const lowConfidence = {
      ...successResponse.answers,
      slot_target: { ...successResponse.answers.slot_target, confidence: 0.1 },
    };
    const parsed = parseIntentAnswers(lowConfidence, DEFAULT_THRESHOLDS);
    expect(parsed.slots.target).toBeNull();
  });

  it("nulls a slot answer that resolved to the 'none' sentinel even at high confidence", () => {
    const noneChosen = {
      ...successResponse.answers,
      slot_target: { type: "choice", choice: "none", confidence: 0.99, probabilities: { none: 0.99 } },
    };
    const parsed = parseIntentAnswers(noneChosen, DEFAULT_THRESHOLDS);
    expect(parsed.slots.target).toBeNull();
  });

  it("throws ResponseValidationError, never a value, on a malformed 2xx body (missing rung answer)", () => {
    expect(() => parseIntentAnswers(malformedResponse.answers, DEFAULT_THRESHOLDS)).toThrow(
      ResponseValidationError,
    );
  });

  it("throws ResponseValidationError when a choice label isn't one of the closed set (grammar-constraint violated somehow)", () => {
    const badLabel = {
      ...successResponse.answers,
      mode: { type: "choice", choice: "NOT_A_REAL_MODE", confidence: 0.9, probabilities: { NOT_A_REAL_MODE: 0.9 } },
    };
    expect(() => parseIntentAnswers(badLabel, DEFAULT_THRESHOLDS)).toThrow(ResponseValidationError);
  });

  it("throws ResponseValidationError when confidence is outside 0..1", () => {
    const badConfidence = {
      ...successResponse.answers,
      mode: { ...successResponse.answers.mode, confidence: 1.4 },
    };
    expect(() => parseIntentAnswers(badConfidence, DEFAULT_THRESHOLDS)).toThrow(ResponseValidationError);
  });

  it("throws ResponseValidationError when answers is not an object at all", () => {
    expect(() => parseIntentAnswers(null, DEFAULT_THRESHOLDS)).toThrow(ResponseValidationError);
    expect(() => parseIntentAnswers("nope", DEFAULT_THRESHOLDS)).toThrow(ResponseValidationError);
  });
});
