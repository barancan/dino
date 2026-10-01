import type { EntryType } from "@typesafe-ai/sdk";
import type { IntentSet, InputEvent, ResolveOutcome } from "../../contracts/intent";
import type { SurfaceState } from "../../contracts/surface";
import type { AnyTool } from "../../contracts/tool";
import { parseIntentAnswers } from "./answers";
import { mapErrorToFailure } from "./errors";
import { createJevCaller, type SystemOneCaller } from "./jev-client";
import { defaultLogger, type ResolverLogger } from "./log";
import { buildProjection } from "./projection";
import { buildQuestions } from "./questions";
import { deriveScopeCandidates } from "./scope";
import { DEFAULT_THRESHOLDS, type ThresholdConfig } from "./thresholds";

export interface ResolveDeps<I extends string> {
  intents: IntentSet<I>;
  /** For scope candidate derivation — `union of tool.scopes ∪ provenance
   *  scopes ∪ NO_SCOPE` (`Docs/06-runtime-design.md`, "The tools inversion"). */
  tools: readonly AnyTool[];
  /** A library's host owns its keys (ADR 0009) — never `process.env`
   *  reached into directly by this function, never a request body. Empty
   *  or missing means "not configured", the first and most literal failure
   *  mode, not an exception. */
  apiKey: string;
  model: string;
  /** Injected for tests — a fake never touches the network. */
  caller?: SystemOneCaller;
  /** Injectable clock for deterministic latency assertions in tests. */
  now?: () => number;
  log?: ResolverLogger;
  thresholds?: ThresholdConfig;
  /** From principles.escalation.examples; merged into the rung criteria. */
  rungExamples?: Partial<Record<"text" | "card" | "takeover", readonly string[]>>;
  /** Per-attempt timeout in ms, forwarded to the SDK call. */
  timeoutMs?: number;
}

/**
 * Resolves one InputEvent (utterance, manipulation, or ambient — one
 * pipeline, not three) into a ResolveOutcome: either a calibrated
 * IntentResult or a typed IntentFailure. Never throws for an ordinary
 * failure mode — every branch below returns a value
 * (Docs/decisions/0002-jev-direct.md: failure is a value, not an exception).
 *
 * REWRITTEN from `feature/poc-implementation`'s `src/resolver/resolve.ts`:
 * no `CredentialStore` — this milestone drops the runtime credential store
 * (ADR 0009), so the caller (`createDino`) already resolved `apiKey`/`model`
 * from `config.models.classifier` before calling this.
 */
export async function resolveIntent<I extends string>(
  event: InputEvent,
  state: SurfaceState<I> | null,
  recentIntents: readonly I[],
  deps: ResolveDeps<I>,
): Promise<ResolveOutcome<I>> {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? defaultLogger;
  const thresholds = deps.thresholds ?? DEFAULT_THRESHOLDS;
  const startedAt = now();
  const elapsed = () => now() - startedAt;

  if (!deps.apiKey || deps.apiKey.trim() === "") {
    const latencyMs = elapsed();
    log({ latencyMs, modelVersion: "unconfigured", outcome: "failure", failureReason: "not_configured", eventKind: event.kind });
    return {
      failed: true,
      reason: "not_configured",
      latencyMs,
      detail: "the classifier has no apiKey configured (models.classifier.apiKey)",
    };
  }

  const projection = buildProjection(event, state, recentIntents);
  const scopeCandidates = deriveScopeCandidates(state, deps.tools);
  const questions = buildQuestions(deps.intents, projection, scopeCandidates, deps.tools, deps.rungExamples);
  const caller = deps.caller ?? createJevCaller(deps.apiKey);

  try {
    const result = await caller(
      { state: projection as unknown as EntryType, questions, model: deps.model },
      deps.timeoutMs !== undefined ? { timeout: deps.timeoutMs } : undefined,
    );
    const parsed = parseIntentAnswers(deps.intents, result.answers, thresholds);
    const latencyMs = elapsed();
    const servedModel = typeof result.model === "string" && result.model.length > 0 ? result.model : deps.model;
    log({ latencyMs, modelVersion: servedModel, outcome: "success", eventKind: event.kind });
    return { ...parsed, latencyMs, modelVersion: servedModel };
  } catch (err) {
    const latencyMs = elapsed();
    const failure = mapErrorToFailure(err, latencyMs);
    log({
      latencyMs,
      modelVersion: deps.model,
      outcome: "failure",
      failureReason: failure.reason,
      eventKind: event.kind,
    });
    return failure;
  }
}
