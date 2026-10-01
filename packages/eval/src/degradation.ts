/**
 * Resolver degradation: force a 429, a timeout, and a malformed 2xx body, and prove
 * each becomes a typed `IntentFailure` — never a throw, never a substituted provider
 * (ADR 0002, `Docs/decisions/0002-jev-direct.md`). Drives the REAL `resolveIntent` +
 * `createJevCaller` from `@dino/core/server` over the fake fetches in `./fakeTransport`
 * — the same "real SDK, fake HTTP" discipline the rest of this package follows, not a
 * hand-rolled mock of `mapErrorToFailure`'s own branches.
 */
import { defineIntents, isIntentFailure, type IntentFailure, type ResolveOutcome } from "@dino/core";
import { createJevCaller, resolveIntent, DEFAULT_THRESHOLDS } from "@dino/core/server";
import { createHangingFetch, createMalformedFetch, createRateLimitedFetch } from "./fakeTransport";

const degradationIntents = defineIntents({
  A: "Intent A, for degradation testing only.",
  B: "Intent B, for degradation testing only.",
});

export type DegradationMode = "rate_limited" | "timeout" | "malformed";

async function resolveWithFetch(fetchImpl: typeof fetch, timeoutMs?: number): Promise<ResolveOutcome<"A" | "B">> {
  const caller = createJevCaller("fake-key", { fetch: fetchImpl });
  return resolveIntent(
    { kind: "utterance", text: "anything", at: "2026-10-01T00:00:00Z" },
    null,
    [],
    { intents: degradationIntents, tools: [], apiKey: "fake-key", model: "jev-1.13.0", caller, thresholds: DEFAULT_THRESHOLDS, timeoutMs },
  );
}

export interface DegradationResult {
  mode: DegradationMode;
  outcome: ResolveOutcome<"A" | "B">;
  threw: boolean;
}

/** Forces all three modes and returns each outcome — never throws out of this
 *  function itself; a `threw: true` entry would mean ADR 0002's discipline broke. */
export async function evalResolverDegradation(): Promise<DegradationResult[]> {
  const cases: Array<{ mode: DegradationMode; run: () => Promise<ResolveOutcome<"A" | "B">> }> = [
    { mode: "rate_limited", run: () => resolveWithFetch(createRateLimitedFetch()) },
    { mode: "timeout", run: () => resolveWithFetch(createHangingFetch(), 20) },
    { mode: "malformed", run: () => resolveWithFetch(createMalformedFetch()) },
  ];

  const results: DegradationResult[] = [];
  for (const c of cases) {
    try {
      const outcome = await c.run();
      results.push({ mode: c.mode, outcome, threw: false });
    } catch (err) {
      // Recorded, not swallowed — a throw here is the failure this eval exists to
      // surface, so it becomes DATA (a result with `threw: true`), not an exception
      // that aborts the whole eval run.
      results.push({
        mode: c.mode,
        outcome: { failed: true, reason: "network", latencyMs: 0, detail: err instanceof Error ? err.message : String(err) } satisfies IntentFailure,
        threw: true,
      });
    }
  }
  return results;
}

export function expectedReason(mode: DegradationMode): IntentFailure["reason"] {
  if (mode === "rate_limited") return "rate_limited";
  if (mode === "timeout") return "timeout";
  return "invalid_response";
}

export { isIntentFailure };
