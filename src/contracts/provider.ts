import { z } from "zod";
import { connectionIdSchema } from "./credentials";
import type { ConnectionId } from "./credentials";
import type { SurfaceState, SurfacePatch } from "./surface";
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
   * How this model takes thinking configuration. Current models take
   * { type: "adaptive" }; Haiku 4.5 still takes budget_tokens. The composer must
   * resolve this per model rather than hardcoding one shape.
   */
  thinking: z.enum(["adaptive", "budget_tokens"]),
  /**
   * False means tool_choice "any"/{type:"tool"} returns a 400 on this model.
   * The composer therefore uses tool_choice "auto" + strict:true + an explicit
   * instruction naming the tool, which is valid across the whole allowlist.
   */
  forcedToolChoice: z.boolean(),
  notes: z.string().optional(),
});
export type ModelOption = z.infer<typeof modelOptionSchema>;

/**
 * Shared because three packages need the same list: E builds the registry,
 * F shapes requests per model, H runs the cross-model comparison.
 * Verified against Anthropic's model documentation, 2026-09-29.
 */
export const ANTHROPIC_MODELS: readonly ModelOption[] = [
  {
    id: "claude-opus-5",
    label: "Claude Opus 5",
    contextWindow: 1_000_000,
    thinking: "adaptive",
    forcedToolChoice: true,
    notes: "Default. Best balance of capability and cost for composition.",
  },
  {
    id: "claude-sonnet-5",
    label: "Claude Sonnet 5",
    contextWindow: 1_000_000,
    thinking: "adaptive",
    forcedToolChoice: true,
  },
  {
    id: "claude-haiku-4-5",
    label: "Claude Haiku 4.5",
    contextWindow: 200_000,
    thinking: "budget_tokens",
    forcedToolChoice: true,
    notes: "Takes budget_tokens, not adaptive. Cheapest composer option.",
  },
  {
    id: "claude-fable-5-1",
    label: "Claude Fable 5.1",
    contextWindow: 1_000_000,
    thinking: "adaptive",
    forcedToolChoice: false,
    notes: "Forced tool choice returns 400. Most capable, highest cost.",
  },
] as const;

export const ANTHROPIC_DEFAULT_MODEL = "claude-opus-5";

/**
 * Deliberately empty. Agent E populates this against OpenAI's current model
 * documentation at implementation time — inventing ids here would be a runtime
 * 404 shipped as a constant.
 */
export const OPENAI_MODELS: readonly ModelOption[] = [];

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
