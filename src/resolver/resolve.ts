import type { CredentialStore } from "@/contracts/credentials";
import type { InputEvent, Mode, ResolveOutcome } from "@/contracts/intent";
import type { SurfaceState } from "@/contracts/surface";
import { parseIntentAnswers } from "./answers";
import { mapErrorToFailure } from "./errors";
import { createJevCaller, resolveModelVersion, type SystemOneCaller } from "./jev-client";
import { defaultLogger, type ResolverLogger } from "./log";
import { buildProjection } from "./projection";
import { buildQuestions } from "./questions";
import { deriveScopeCandidates } from "./scope";
import { DEFAULT_THRESHOLDS, type ThresholdConfig } from "./thresholds";

export interface ResolveDeps {
  /** Server-side only. The route is the only path to this; never construct a
   *  CredentialStore anywhere a browser bundle can reach. */
  credentialStore: CredentialStore;
  /** Injected for tests — a fake never touches the network, which is how the
   *  test suite guarantees it never hits the live API. Omitted in production,
   *  where a real caller is built from the credential store's secret. */
  caller?: SystemOneCaller;
  /** Injectable clock for deterministic latency assertions in tests. */
  now?: () => number;
  log?: ResolverLogger;
  thresholds?: ThresholdConfig;
  /** Per-attempt timeout in ms, forwarded to the SDK call. SDK default: 10000. */
  timeoutMs?: number;
}

/**
 * Resolves one InputEvent (utterance, manipulation, or ambient — one pipeline,
 * not three) into a ResolveOutcome: either a calibrated IntentResult or a
 * typed IntentFailure. Never throws for an ordinary failure mode — every
 * branch below returns a value. See Docs/decisions/0002-jev-direct.md:
 * failure is a value, not an exception.
 *
 * No fallback, ever: a 429, a timeout, a malformed response, or an
 * unconfigured connection returns IntentFailure directly. Nothing here
 * retries into another model or version, and nothing substitutes a default
 * intent.
 */
export async function resolveIntent(
  event: InputEvent,
  state: SurfaceState | null,
  recentIntents: readonly Mode[],
  deps: ResolveDeps,
): Promise<ResolveOutcome> {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? defaultLogger;
  const thresholds = deps.thresholds ?? DEFAULT_THRESHOLDS;
  const startedAt = now();
  const elapsed = () => now() - startedAt;

  // The key comes from CredentialStore.readSecret — never process.env, never
  // a request body (hard constraint). An unconfigured connection is not an
  // exception, it's the first and most literal failure mode.
  const secret = await deps.credentialStore.readSecret("typesafe");
  if (secret === null) {
    const latencyMs = elapsed();
    log({ latencyMs, modelVersion: "unconfigured", outcome: "failure", failureReason: "not_configured", eventKind: event.kind });
    return {
      failed: true,
      reason: "not_configured",
      latencyMs,
      detail: "typesafe connection has no secret configured",
    };
  }

  const status = await deps.credentialStore.status("typesafe");
  const modelVersion = resolveModelVersion(status.settings);

  const projection = buildProjection(event, state, recentIntents);
  const scopeCandidates = deriveScopeCandidates(state);
  const questions = buildQuestions(projection, scopeCandidates);
  const caller = deps.caller ?? createJevCaller(secret);

  try {
    const result = await caller(
      { state: projection, questions, model: modelVersion },
      deps.timeoutMs !== undefined ? { timeout: deps.timeoutMs } : undefined,
    );
    const parsed = parseIntentAnswers(result.answers, thresholds);
    const latencyMs = elapsed();
    const servedModel = typeof result.model === "string" && result.model.length > 0 ? result.model : modelVersion;
    log({ latencyMs, modelVersion: servedModel, outcome: "success", eventKind: event.kind });
    return { ...parsed, latencyMs, modelVersion: servedModel };
  } catch (err) {
    const latencyMs = elapsed();
    const failure = mapErrorToFailure(err, latencyMs);
    log({
      latencyMs,
      modelVersion,
      outcome: "failure",
      failureReason: failure.reason,
      eventKind: event.kind,
    });
    return failure;
  }
}
