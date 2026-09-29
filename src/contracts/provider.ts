import { z } from "zod";
import { connectionIdSchema } from "./credentials";
import type { ConnectionId } from "./credentials";
import { sourceRefSchema } from "./surface";
import type { SurfaceState, SurfacePatch, SourceRef } from "./surface";
import type { IntentResult } from "./intent";
import type { DataRecord } from "./pack";
import type { PatchValidator } from "./component";

/**
 * Providers are a registry, not a hardcoded pair. Adding one is a new spec
 * object. See Docs/decisions/0005-runtime-connections.md
 *
 * The user picks a model from a SERVER-CURATED allowlist; they never type an id.
 * A wrong id is a runtime 404 nobody can debug from the UI.
 */
export const modelOptionSchema = z.object({
  /** Exact API model id. Never constructed, never date-suffixed. */
  id: z.string(),
  label: z.string(),
  contextWindow: z.number().int().positive(),
  /**
   * ANTHROPIC MESSAGES API ONLY. Current models take { type: "adaptive" };
   * Haiku 4.5 still takes budget_tokens, so the composer resolves this per model
   * rather than hardcoding one shape.
   *
   * Absent means this concept does not apply to the model — OpenAI uses leveled
   * `reasoning.effort` instead, and a classifier has no thinking configuration at
   * all. Do not invent a value to fill the field; absence is the honest answer,
   * and the composer branches per provider regardless.
   */
  thinking: z.enum(["adaptive", "budget_tokens"]).optional(),
  /**
   * False means tool_choice "any"/{type:"tool"} returns a 400 on this model, so
   * the composer uses tool_choice "auto" + strict:true + an explicit instruction
   * naming the tool — valid across the whole allowlist.
   *
   * Absent means the model takes no tools at all.
   */
  forcedToolChoice: z.boolean().optional(),
  /**
   * USD per million tokens. Real published figures, not buckets — a settings UI
   * can bucket them however it likes, but the contract carries verifiable
   * numbers so nobody has to editorialize "is this the cheap one".
   *
   * Absent means we have not verified pricing for this provider. Absence is the
   * honest answer; do not estimate.
   */
  inputPerMTok: z.number().positive().optional(),
  outputPerMTok: z.number().positive().optional(),
  notes: z.string().optional(),
});
export type ModelOption = z.infer<typeof modelOptionSchema>;

/**
 * Shared because three packages need the same list: E builds the registry,
 * F shapes requests per model, H runs the cross-model comparison.
 * Verified against Anthropic's model documentation, 2026-09-29, including
 * published per-MTok pricing.
 */
export const ANTHROPIC_MODELS: readonly ModelOption[] = [
  {
    id: "claude-opus-5",
    label: "Claude Opus 5",
    contextWindow: 1_000_000,
    inputPerMTok: 5,
    outputPerMTok: 25,
    thinking: "adaptive",
    forcedToolChoice: true,
    notes: "Default. Best balance of capability and cost for composition.",
  },
  {
    id: "claude-sonnet-5",
    label: "Claude Sonnet 5",
    contextWindow: 1_000_000,
    inputPerMTok: 2,
    outputPerMTok: 10,
    thinking: "adaptive",
    forcedToolChoice: true,
  },
  {
    id: "claude-haiku-4-5",
    label: "Claude Haiku 4.5",
    contextWindow: 200_000,
    inputPerMTok: 1,
    outputPerMTok: 5,
    thinking: "budget_tokens",
    forcedToolChoice: true,
    notes: "Takes budget_tokens, not adaptive. Cheapest composer option.",
  },
  {
    id: "claude-fable-5-1",
    label: "Claude Fable 5.1",
    contextWindow: 1_000_000,
    inputPerMTok: 10,
    outputPerMTok: 50,
    thinking: "adaptive",
    forcedToolChoice: false,
    notes: "Forced tool choice returns 400. Most capable, highest cost.",
  },
] as const;

export const ANTHROPIC_DEFAULT_MODEL = "claude-opus-5";

/**
 * Verified against OpenAI's own API model documentation at
 * https://developers.openai.com/api/docs/models (platform.openai.com/docs/models
 * redirects there), 2026-09-29 — the flagship GPT-6 family, fetched per-model page
 * for id, context window and reasoning support. Not from memory: this project's
 * training cutoff predates GPT-6, so every id below was confirmed against the live
 * docs rather than guessed.
 *
 * OpenAI has no `forcedToolChoice`-style 400 documented for any of these three —
 * unlike `claude-fable-5-1`, forcing `tool_choice` is not flagged as unsupported.
 * Reasoning is a leveled `reasoning.effort` param (`none`/`low`/`medium`/`high`/
 * `xhigh`/`max`), not Anthropic's budget_tokens vs adaptive split. These entries
 * therefore carry **no** `thinking` value: it is an Anthropic Messages API concept
 * and does not apply here. Agent F resolves `reasoning.effort` per provider from
 * the levels recorded in `notes`.
 */
export const OPENAI_MODELS: readonly ModelOption[] = [
  {
    id: "gpt-6-sol",
    label: "GPT-6 Sol",
    contextWindow: 1_050_000,
    forcedToolChoice: true,
    notes:
      "Default. Built for complex coding and agentic workflows. reasoning.effort: " +
      "none | low | medium (default) | high | xhigh | max.",
  },
  {
    id: "gpt-6-luna",
    label: "GPT-6 Luna",
    contextWindow: 1_050_000,
    forcedToolChoice: true,
    notes:
      "Cheapest GPT-6 tier, for cost-sensitive/high-volume workloads. Same " +
      "reasoning.effort levels as Sol, defaulting to medium.",
  },
  {
    id: "gpt-6-astra",
    label: "GPT-6 Astra",
    contextWindow: 1_050_000,
    forcedToolChoice: true,
    notes:
      "Most capable GPT-6 tier, for the hardest end-to-end work. reasoning.effort " +
      "has no none option here: low | medium | high | xhigh | max only.",
  },
] as const;

/** Pinned. Never "jev-latest" — aliases move and thresholds are per-version. */
export const JEV_DEFAULT_MODEL = "jev-1.13.0";

/** Behavioural. */
export interface ProviderSpec {
  id: ConnectionId;
  label: string;
  models: readonly ModelOption[];
  defaultModel: string;
  /** Non-secret config for this provider. */
  settingsSchema: z.ZodType;
  test(secret: string, settings: unknown): Promise<{ ok: boolean; detail: string }>;
}

export interface ComposeInput {
  intent: IntentResult;
  /** Null on cold start. Non-null means continuity applies — and "extend" is the
   *  default and the common case. A composer that regenerates every turn has
   *  failed its primary requirement. */
  state: SurfaceState | null;
  /** Already retrieved. The composer does not fetch. */
  records: DataRecord[];
  validator: PatchValidator;
  /** Resolved from settings, never hardcoded. */
  model: string;
}

/**
 * Tier 3 is out of scope for the composer. On a genuine catalog miss it reports
 * the need and stops — a typed outcome, not an exception. Agent L consumes
 * "synthesis_needed" later.
 */
export const composeOutcomeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("patches"), patches: z.array(z.unknown()) }),
  /**
   * Rung one: an answer in prose, with no change to the canvas.
   *
   * Added after the MONITOR slice found this unexpressible. Principle 3 says most
   * turns should stay on the bottom rung and that the hard problem is deciding
   * NOT to generate an interface — but there was no variant for "just a
   * sentence", so a `text`-gated turn resolved correctly and then did nothing.
   * The ladder's most-used rung had no way to return its answer.
   *
   * Renders in the transcript rail, not the canvas. `sources` may be empty — an
   * honest "I don't know" has nothing to cite — but the field is required so a
   * prose answer that DOES make claims cannot omit them.
   */
  z.object({
    kind: z.literal("prose"),
    text: z.string(),
    sources: z.array(sourceRefSchema),
  }),
  z.object({
    kind: z.literal("synthesis_needed"),
    /** What the surface must express that the catalog cannot. */
    need: z.string(),
    bestMatch: z
      .object({ type: z.string(), confidence: z.number() })
      .nullable(),
  }),
]);

export type ComposeOutcome =
  | { kind: "patches"; patches: SurfacePatch[] }
  /** Rung one — prose in the rail, canvas untouched. See the schema above. */
  | { kind: "prose"; text: string; sources: SourceRef[] }
  | {
      kind: "synthesis_needed";
      need: string;
      bestMatch: { type: string; confidence: number } | null;
    };

export interface ComposerProvider {
  id: ConnectionId;
  compose(input: ComposeInput): AsyncIterable<ComposeOutcome>;
}

export { connectionIdSchema };
