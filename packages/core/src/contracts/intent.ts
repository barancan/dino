import { z } from "zod";
import { RUNGS, CONTINUITY, rungSchema, continuitySchema } from "./surface";
import type { Rung, Continuity } from "./surface";

/**
 * The developer's intent taxonomy, captured ONCE.
 *
 * This is the thing dino used to hardcode as `MODES`. Now it is data the developer
 * supplies, and `I` — the union of their intent names — is inferred from it and
 * threaded through SurfaceState, SurfacePatch, ComponentMeta, IntentResult and the
 * Dino instance. Nothing else needs a type parameter.
 *
 * `criteria` is what the classifier reads: one sentence per intent, written to
 * SEPARATE the intents from each other. Jev selects over these. It was called
 * MODE_CRITERIA and lived in the resolver; it is the developer's, so it lives here.
 *
 * Lives in a file shared by client and server (pure data, no secrets), so both
 * sides infer the same `I` with no type-only import tricks.
 */
/**
 * One intent's description, as the classifier reads it. A string is fine when the
 * intents are far apart. When two keep getting confused, the vendor's own guidance
 * is to describe each as an object: what it covers, what belongs to a NEIGHBOUR
 * instead, and a few example inputs. Field names are ours; the API reserves none.
 */
export type IntentCriteria =
  | string
  | { what: string; not_for?: string; examples?: readonly string[] };

export interface IntentSet<I extends string> {
  /** Non-empty. Insertion-ordered at runtime; a set at the type level, because
   *  `keyof` is an unordered union. Order carries no meaning anywhere. */
  readonly names: readonly [I, ...I[]];
  readonly criteria: Readonly<Record<I, IntentCriteria>>;
  /** z.enum(names), built once. Pass to the schema factories in ./surface. */
  readonly schema: z.ZodEnum<{ [K in I]: K }>;
}

export function defineIntents<const T extends Readonly<Record<string, IntentCriteria>>>(
  criteria: T,
): IntentSet<keyof T & string> {
  type I = keyof T & string;
  const names = Object.keys(criteria) as I[];
  if (names.length === 0) throw new Error("defineIntents: at least one intent is required");
  for (const [name, c] of Object.entries(criteria)) {
    const text = typeof c === "string" ? c : c.what;
    if (!text || !text.trim()) throw new Error(`defineIntents: intent "${name}" has empty criteria`);
  }
  const tuple = names as unknown as readonly [I, ...I[]];
  return {
    names: tuple,
    criteria,
    schema: z.enum(tuple) as unknown as z.ZodEnum<{ [K in I]: K }>,
  };
}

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
     * The manipulation rendered as a sentence by ManipulationSpec.describe(). The
     * shell populates it — the shell owns the catalog, the resolver does not.
     * Without it the resolver only gets "user performed X on Y", a far weaker
     * classification signal. Optional so the resolver works without a catalog.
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
 * build on — not just the top label. A strong runner-up (>0.25) is a UI
 * primitive: the honest, renderable version of "I am not sure what you meant".
 */
export interface Classification<T extends string = string> {
  choice: T;
  /** Sums to 1. */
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

export interface IntentResult<I extends string = string> {
  mode: Classification<I>;
  /** The escalation gate. Principle 3 as a measured threshold, not a heuristic. */
  rung: Classification<Rung>;
  continuity: Classification<Continuity>;
  /** Which tool scope this concerns. Advisory: a confident scope narrows the fetch
   *  tools offered; a hesitant one narrows nothing. */
  scope: Classification<string>;
  /** Closed-set labels only — the classifier has no generation primitive and
   *  cannot lift free text out of an utterance. Open extraction is the composer's. */
  slots: Record<string, string | null>;
  latencyMs: number;
  /** Pinned, recorded on every call. Aliases move; thresholds do not follow. */
  modelVersion: string;
}

export const intentResultSchemaFor = <I extends string>(intents: IntentSet<I>) =>
  z.object({
    mode: classificationSchema(intents.names),
    rung: classificationSchema(RUNGS),
    continuity: classificationSchema(CONTINUITY),
    scope: z.object({
      choice: z.string(),
      probabilities: z.record(z.string(), z.number()),
      confidence: z.number().min(0).max(1),
    }),
    slots: z.record(z.string(), z.string().nullable()),
    latencyMs: z.number().nonnegative(),
    modelVersion: z.string(),
  });

/**
 * Returned when the resolver fails. Degradation is explicit and VISIBLE — never a
 * silent fallback to another model, never a substituted default intent. A value,
 * not an exception. See Docs/decisions/0002-jev-direct.md
 */
export const intentFailureSchema = z.object({
  failed: z.literal(true),
  reason: z.enum(["rate_limited", "timeout", "invalid_response", "network", "not_configured"]),
  latencyMs: z.number().nonnegative(),
  detail: z.string().optional(),
});
export type IntentFailure = z.infer<typeof intentFailureSchema>;

export type ResolveOutcome<I extends string = string> = IntentResult<I> | IntentFailure;

export const isIntentFailure = <I extends string>(o: ResolveOutcome<I>): o is IntentFailure =>
  "failed" in o && o.failed === true;

/**
 * The compact projection sent as classifier state. NEVER a transcript dump.
 * Vendor-documented failure mode: accuracy falls as state grows with content
 * unrelated to the decision. The resolver enforces a byte budget on this.
 */
export interface StateProjection<I extends string = string> {
  /** The utterance, or InputEvent.description for a manipulation. */
  event: string;
  surfaceMode: I | null;
  /** Deduped. */
  componentTypes: string[];
  activeScope: string | null;
  /** Labels only, max 3. */
  recentIntents: I[];
}

/**
 * Confidence thresholds, per question. A data contract because it crosses a
 * boundary: display-principles config writes it, the resolver reads it. Real values
 * come from a confidence-vs-accuracy curve; anything before that is a placeholder.
 * Thresholds do NOT transfer between question types or model versions.
 */
export const questionThresholdsSchema = z.object({
  confidence: z.number().min(0).max(1),
  runnerUp: z.number().min(0).max(1),
});
export type QuestionThresholds = z.infer<typeof questionThresholdsSchema>;

export const thresholdConfigSchema = z.object({
  mode: questionThresholdsSchema,
  rung: questionThresholdsSchema,
  continuity: questionThresholdsSchema,
  scope: questionThresholdsSchema,
  slots: questionThresholdsSchema,
});
export type ThresholdConfig = z.infer<typeof thresholdConfigSchema>;

export { rungSchema, continuitySchema };
export type { Rung, Continuity };
