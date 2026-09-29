import { z } from "zod";
import { modeSchema, MODES, RUNGS, CONTINUITY } from "./surface";
import type { Mode } from "./surface";

/**
 * One input pipeline, not two.
 *
 * A typed message, a click on a generated element, and an ambient trigger all
 * enter here in the same shape. That is what "manipulation is prompting" means
 * mechanically — and it is why most interactions never reach a frontier model.
 */
export const inputEventSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("utterance"), text: z.string(), at: z.string() }),
  z.object({
    kind: z.literal("manipulation"),
    componentId: z.string(),
    action: z.string(),
    payload: z.record(z.string(), z.unknown()),
    /**
     * The manipulation rendered as a sentence by ManipulationSpec.describe().
     *
     * The SHELL populates this, because the shell owns the component catalog and
     * the resolver does not. Without it the resolver can only produce a generic
     * "user performed X on Y" string, which is a far weaker classification signal
     * than "filtered to 7 accounts that churned within 60 days" — and a weaker
     * expression of the claim that a click is a sentence.
     *
     * Optional so the resolver stays usable without a catalog; agent G must
     * always set it.
     */
    description: z.string().optional(),
    at: z.string(),
  }),
  z.object({
    kind: z.literal("ambient"),
    trigger: z.enum(["cold-start", "data-change"]),
    at: z.string(),
  }),
]);
export type InputEvent = z.infer<typeof inputEventSchema>;

/**
 * A calibrated classification. The probability distribution is the thing we
 * actually build on — not just the top label.
 *
 * Thresholds are per-question and empirical, derived from our own
 * confidence-vs-accuracy curve. They do NOT transfer between question types and
 * must be re-derived on every model version bump.
 */
export interface Classification<T extends string = string> {
  choice: T;
  /** Sums to 1. A strong runner-up (>0.25) is a UI primitive: the honest,
   *  renderable version of "I am not sure what you meant". */
  probabilities: Record<string, number>;
  confidence: number;
}

export const classificationSchema = <const T extends readonly [string, ...string[]]>(
  values: T,
) =>
  z.object({
    choice: z.enum(values),
    probabilities: z.record(z.string(), z.number()),
    confidence: z.number().min(0).max(1),
  });

export const intentResultSchema = z.object({
  mode: classificationSchema(MODES),
  /** The escalation gate. Principle 3 as a measured threshold rather than a heuristic. */
  rung: classificationSchema(RUNGS),
  continuity: classificationSchema(CONTINUITY),
  scope: z.object({
    choice: z.string(),
    probabilities: z.record(z.string(), z.number()),
    confidence: z.number().min(0).max(1),
  }),
  slots: z.record(z.string(), z.string().nullable()),
  latencyMs: z.number().nonnegative(),
  /** Pinned, and recorded on every call. Aliases move; thresholds do not follow. */
  modelVersion: z.string(),
});
export type IntentResult = z.infer<typeof intentResultSchema>;

/**
 * Returned when the resolver fails. Degradation is explicit and VISIBLE — never
 * a silent fallback to another model, and never a substituted default intent.
 * See Docs/decisions/0002-jev-direct.md
 */
export const intentFailureSchema = z.object({
  failed: z.literal(true),
  reason: z.enum([
    "rate_limited",
    "timeout",
    "invalid_response",
    "network",
    "not_configured",
  ]),
  latencyMs: z.number().nonnegative(),
  detail: z.string().optional(),
});
export type IntentFailure = z.infer<typeof intentFailureSchema>;

export type ResolveOutcome = IntentResult | IntentFailure;

export const isIntentFailure = (o: ResolveOutcome): o is IntentFailure =>
  "failed" in o && o.failed === true;

/**
 * The compact projection sent as Jev `state`. NEVER a transcript dump.
 *
 * This is an architectural requirement, not an optimization: Typesafe's own
 * jaggedness documentation states that accuracy falls as state grows with
 * content unrelated to the decision. Agent D enforces a byte budget on this.
 */
export const stateProjectionSchema = z.object({
  /** The utterance, or InputEvent.description for a manipulation — falling back
   *  to a generic rendering only when the shell did not supply one. */
  event: z.string(),
  surfaceMode: modeSchema.nullable(),
  /** Deduped. */
  componentTypes: z.array(z.string()),
  activeScope: z.string().nullable(),
  /** Labels only, max 3. */
  recentIntents: z.array(modeSchema).max(3),
});
export type StateProjection = z.infer<typeof stateProjectionSchema>;

/**
 * Confidence thresholds, per question.
 *
 * A data contract rather than a resolver constant because it crosses a boundary:
 * the settings UI writes it, the connection store persists it, and the resolver
 * reads it back. Agent H derives the real values from a confidence-vs-accuracy
 * curve; whatever ships before that is a placeholder.
 *
 * Thresholds do NOT transfer between question types or model versions —
 * Typesafe's own example shows one question scoring 0.22 as a Noul and 0.99 as a
 * Choice. Re-derive on every model bump.
 */
export const questionThresholdsSchema = z.object({
  /** Below this, a slot's chosen label is discarded rather than surfaced as a
   *  suggestion nobody asked for. */
  confidence: z.number().min(0).max(1),
  /** Above this, a runner-up is "a strong second guess" — the honest, renderable
   *  version of "I am not sure what you meant". */
  runnerUp: z.number().min(0).max(1),
});
export type QuestionThresholds = z.infer<typeof questionThresholdsSchema>;

export const thresholdConfigSchema = z.object({
  mode: questionThresholdsSchema,
  rung: questionThresholdsSchema,
  continuity: questionThresholdsSchema,
  scope: questionThresholdsSchema,
  /** Applied uniformly to every closed-vocabulary slot question; slots are not
   *  named ahead of time, so there is no per-slot config. */
  slots: questionThresholdsSchema,
});
export type ThresholdConfig = z.infer<typeof thresholdConfigSchema>;

export type { Mode };
