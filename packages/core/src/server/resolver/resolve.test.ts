import { describe, expect, it } from "vitest";
import { defineIntents, isIntentFailure } from "../../contracts/intent";
import { resolveIntent } from "./resolve";
import type { SystemOneCaller } from "./jev-client";

const intents = defineIntents({
  FIND: "Find whether a specific item exists.",
  PLAN: "Decide what to cook from what is on hand.",
  RESTOCK: "Track what is running low.",
});

const fakeAnswers = {
  mode: { choice: "FIND", probabilities: { FIND: 0.9 }, confidence: 0.9 },
  rung: { choice: "takeover", probabilities: { takeover: 0.8 }, confidence: 0.8 },
  continuity: { choice: "extend", probabilities: { extend: 0.9 }, confidence: 0.9 },
  scope: { choice: "pantry", probabilities: { pantry: 1 }, confidence: 1 },
};

describe("resolveIntent", () => {
  it("returns not_configured without calling the network when apiKey is empty", async () => {
    let called = false;
    const caller: SystemOneCaller = async () => {
      called = true;
      throw new Error("should never be called");
    };
    const outcome = await resolveIntent(
      { kind: "utterance", text: "do we have paprika", at: "t" },
      null,
      [],
      { intents, tools: [], apiKey: "", model: "jev-1.13.0", caller },
    );
    expect(called).toBe(false);
    expect(isIntentFailure(outcome) && outcome.reason).toBe("not_configured");
  });

  it("returns a calibrated IntentResult on success, never retrying", async () => {
    const caller: SystemOneCaller = async () =>
      ({ model: "jev-1.13.0", answers: fakeAnswers, usage: { input_tokens: 1, output_tokens: 1 } }) as never;
    const outcome = await resolveIntent(
      { kind: "utterance", text: "do we have paprika", at: "t" },
      null,
      [],
      { intents, tools: [], apiKey: "key", model: "jev-1.13.0", caller, now: () => 0 },
    );
    expect(isIntentFailure(outcome)).toBe(false);
    if (!isIntentFailure(outcome)) {
      expect(outcome.mode.choice).toBe("FIND");
      expect(outcome.modelVersion).toBe("jev-1.13.0");
    }
  });

  it("maps a thrown error to a typed failure rather than throwing to the caller", async () => {
    const caller: SystemOneCaller = async () => {
      throw new Error("boom");
    };
    const outcome = await resolveIntent(
      { kind: "utterance", text: "x", at: "t" },
      null,
      [],
      { intents, tools: [], apiKey: "key", model: "jev-1.13.0", caller },
    );
    expect(isIntentFailure(outcome) && outcome.reason).toBe("invalid_response");
  });
});
