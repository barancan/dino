import { z } from "zod";
import { classificationSchema } from "@/contracts/intent";
import type { IntentResult } from "@/contracts/intent";
import { CONTINUITY, MODES, RUNGS } from "@/contracts/surface";
import { ResponseValidationError } from "./errors";
import { NO_TARGET } from "./questions";
import type { ThresholdConfig } from "./thresholds";

/**
 * The SDK's TypeScript types (`ChoiceResponse<T>`) are compile-time only — the
 * client parses JSON and casts it to the generic shape without a runtime
 * guard (see node_modules/@typesafe-ai/sdk/dist/index.d.mts). A 2xx response
 * that doesn't actually hold together (a bad label, a probability outside
 * 0..1, a missing field) would otherwise reach our own code as if it were
 * trustworthy. We re-validate every answer against our own contracts, which
 * is also the mechanical reason the "malformed response" IntentFailure
 * exists: literal, not hypothetical.
 */

/** Mirrors src/contracts/intent.ts's inline scope schema — `scope` is a
 *  Classification<string>, not a fixed enum, so it can't use
 *  `classificationSchema`, which requires a literal tuple. */
const genericClassificationSchema = z.object({
  choice: z.string(),
  probabilities: z.record(z.string(), z.number()),
  confidence: z.number().min(0).max(1),
});

const modeAnswerSchema = classificationSchema(MODES);
const rungAnswerSchema = classificationSchema(RUNGS);
const continuityAnswerSchema = classificationSchema(CONTINUITY);

/**
 * Validates and reshapes the raw `answers` map from a `systemOne` call into
 * the fields of `IntentResult` (everything except `latencyMs`/`modelVersion`,
 * which the caller already knows independent of the response body).
 *
 * Throws `ResponseValidationError` on anything that doesn't validate —
 * callers map that to `IntentFailure.reason === "invalid_response"`.
 */
export function parseIntentAnswers(
  rawAnswers: unknown,
  thresholds: ThresholdConfig,
): Pick<IntentResult, "mode" | "rung" | "continuity" | "scope" | "slots"> {
  if (typeof rawAnswers !== "object" || rawAnswers === null) {
    throw new ResponseValidationError("answers is not an object");
  }
  const answers = rawAnswers as Record<string, unknown>;

  const mode = modeAnswerSchema.safeParse(answers.mode);
  if (!mode.success) {
    throw new ResponseValidationError(`mode answer malformed: ${mode.error.message}`);
  }
  const rung = rungAnswerSchema.safeParse(answers.rung);
  if (!rung.success) {
    throw new ResponseValidationError(`rung answer malformed: ${rung.error.message}`);
  }
  const continuity = continuityAnswerSchema.safeParse(answers.continuity);
  if (!continuity.success) {
    throw new ResponseValidationError(`continuity answer malformed: ${continuity.error.message}`);
  }
  const scope = genericClassificationSchema.safeParse(answers.scope);
  if (!scope.success) {
    throw new ResponseValidationError(`scope answer malformed: ${scope.error.message}`);
  }

  // Slot extraction is closed-set (see questions.ts) — a slot is only ever
  // surfaced when Jev's own confidence clears the configured threshold, and
  // never when the model itself picked the "none" sentinel.
  const slots: Record<string, string | null> = {};
  if ("slot_target" in answers) {
    const slotTarget = genericClassificationSchema.safeParse(answers.slot_target);
    if (!slotTarget.success) {
      throw new ResponseValidationError(`slot_target answer malformed: ${slotTarget.error.message}`);
    }
    const trusted = slotTarget.data.confidence >= thresholds.slots.confidence;
    slots.target = trusted && slotTarget.data.choice !== NO_TARGET ? slotTarget.data.choice : null;
  }

  return {
    mode: mode.data,
    rung: rung.data,
    continuity: continuity.data,
    scope: scope.data,
    slots,
  };
}
