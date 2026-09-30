import { z } from "zod";
import { classificationSchema } from "../../contracts/intent";
import type { IntentResult, IntentSet } from "../../contracts/intent";
import { CONTINUITY, RUNGS } from "../../contracts/surface";
import { ResponseValidationError } from "./errors";
import { NO_TARGET } from "./questions";
import type { ThresholdConfig } from "./thresholds";

/**
 * The SDK's TypeScript types are compile-time only — the client parses JSON
 * and casts it to the generic shape without a runtime guard. A 2xx response
 * that doesn't actually hold together (a bad label, a probability outside
 * 0..1, a missing field) would otherwise reach our own code as if it were
 * trustworthy. We re-validate every answer against our own contracts.
 *
 * REWRITTEN from `feature/poc-implementation`'s `src/resolver/answers.ts`
 * (`Docs/06-runtime-design.md`, "What moves"): `modeAnswerSchema` is now
 * built from `intents.names` (the developer's taxonomy) instead of a
 * hardcoded `MODES` tuple.
 */

/** Mirrors `contracts/intent.ts`'s inline scope schema — `scope` is a
 *  Classification<string>, not a fixed enum. */
const genericClassificationSchema = z.object({
  choice: z.string(),
  probabilities: z.record(z.string(), z.number()),
  confidence: z.number().min(0).max(1),
});

const rungAnswerSchema = classificationSchema(RUNGS);
const continuityAnswerSchema = classificationSchema(CONTINUITY);

/**
 * Validates and reshapes the raw `answers` map from a `systemOne` call into
 * the fields of `IntentResult<I>` (everything except `latencyMs`/`modelVersion`,
 * which the caller already knows independent of the response body).
 *
 * Throws `ResponseValidationError` on anything that doesn't validate —
 * callers map that to `IntentFailure.reason === "invalid_response"`.
 */
export function parseIntentAnswers<I extends string>(
  intents: IntentSet<I>,
  rawAnswers: unknown,
  thresholds: ThresholdConfig,
): Pick<IntentResult<I>, "mode" | "rung" | "continuity" | "scope" | "slots"> {
  if (typeof rawAnswers !== "object" || rawAnswers === null) {
    throw new ResponseValidationError("answers is not an object");
  }
  const answers = rawAnswers as Record<string, unknown>;

  const modeAnswerSchema = classificationSchema(intents.names);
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
    mode: mode.data as IntentResult<I>["mode"],
    rung: rung.data,
    continuity: continuity.data,
    scope: scope.data,
    slots,
  };
}
