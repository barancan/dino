import { APIError, APITimeoutError } from "@typesafe-ai/sdk";
import { isIntentFailure, type ResolveOutcome } from "@/contracts/intent";
import { createFixtureCredentialStore } from "@/resolver/credential-store.fixture";
import { resolveIntent, type SystemOneCaller } from "@/resolver";
import { utteranceEvent } from "./resolver-harness";

/**
 * Spec item 6: "force 429 and timeout; assert visible degradation, never a
 * hang and never a silent default." Runs the REAL `resolveIntent` — this
 * doesn't re-test `mapErrorToFailure` (Agent D's own `errors.test.ts` does
 * that exhaustively already); it proves the property Agent H is responsible
 * for at the eval layer: under a forced failure, the call still resolves
 * (never hangs), resolves to a typed `IntentFailure` (never throws out of
 * `resolveIntent`, never silently substitutes a default `IntentResult`), and
 * does so inside a bounded wall-clock time.
 */
export interface DegradationCase {
  name: string;
  caller: SystemOneCaller;
}

export const DEGRADATION_CASES: DegradationCase[] = [
  {
    name: "429 rate limited",
    caller: () => {
      throw APIError.fromResponse(429, { error: "rate limited" }, new Headers());
    },
  },
  {
    name: "request timeout",
    caller: () => {
      throw new APITimeoutError(10_000);
    },
  },
  {
    name: "5xx network failure",
    caller: () => {
      throw APIError.fromResponse(503, { error: "upstream unavailable" }, new Headers());
    },
  },
];

export interface DegradationResult {
  name: string;
  outcome: ResolveOutcome;
  wallClockMs: number;
  visiblyDegraded: boolean;
  hung: boolean;
}

const HANG_BUDGET_MS = 2_000;

export async function runDegradationCase(dcase: DegradationCase): Promise<DegradationResult> {
  const store = createFixtureCredentialStore({ typesafe: { secret: "test-secret" } });
  const startedAt = Date.now();
  const outcome = await resolveIntent(utteranceEvent("anything"), null, [], {
    credentialStore: store,
    caller: dcase.caller,
    log: () => {},
  });
  const wallClockMs = Date.now() - startedAt;
  return {
    name: dcase.name,
    outcome,
    wallClockMs,
    visiblyDegraded: isIntentFailure(outcome),
    hung: wallClockMs > HANG_BUDGET_MS,
  };
}

export async function runAllDegradationCases(): Promise<DegradationResult[]> {
  const results: DegradationResult[] = [];
  for (const dcase of DEGRADATION_CASES) {
    // eslint-disable-next-line no-await-in-loop -- small, fixed set; sequential keeps timing per-case honest
    results.push(await runDegradationCase(dcase));
  }
  return results;
}
