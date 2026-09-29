import type { CredentialStore } from "@/contracts/credentials";
import type { InputEvent, Mode, ResolveOutcome } from "@/contracts/intent";
import { isIntentFailure } from "@/contracts/intent";
import type { SurfaceState } from "@/contracts/surface";
import { resolveIntent, type ResolveDeps, type SystemOneCaller } from "@/resolver";
import type { LabeledUtterance } from "../corpus/utterances";

/**
 * Runs one labeled utterance through the REAL `resolveIntent` — never a
 * hand-rolled mock of what the resolver does. The only thing this module
 * controls is which `CredentialStore` (and, in tests, which fake `caller`)
 * gets injected; `resolve.ts` itself is untouched.
 */
export interface CorpusRunResult {
  item: LabeledUtterance;
  outcome: ResolveOutcome;
  latencyMs: number;
}

export function utteranceEvent(text: string, at = new Date(0).toISOString()): InputEvent {
  return { kind: "utterance", text, at };
}

export async function runCorpusItem(
  item: LabeledUtterance,
  deps: {
    credentialStore: CredentialStore;
    caller?: SystemOneCaller;
    now?: () => number;
    state?: SurfaceState | null;
    recentIntents?: readonly Mode[];
  },
): Promise<CorpusRunResult> {
  const resolveDeps: ResolveDeps = {
    credentialStore: deps.credentialStore,
    ...(deps.caller ? { caller: deps.caller } : {}),
    ...(deps.now ? { now: deps.now } : {}),
    // Silence the resolver's default stdout logger during a 200+ item eval
    // run — the eval harness aggregates its own summary instead.
    log: () => {},
  };
  const startedAt = Date.now();
  const outcome = await resolveIntent(utteranceEvent(item.text), deps.state ?? null, deps.recentIntents ?? [], resolveDeps);
  return { item, outcome, latencyMs: Date.now() - startedAt };
}

export async function runCorpus(
  items: readonly LabeledUtterance[],
  deps: { credentialStore: CredentialStore; caller?: SystemOneCaller; now?: () => number },
): Promise<CorpusRunResult[]> {
  const results: CorpusRunResult[] = [];
  for (const item of items) {
    // Sequential, not `Promise.all`: Jev's documented limit is 1,200
    // requests/min (Docs/02-research.md §2) and a real corpus run should
    // never trip it. Latency is captured per-item regardless.
    // eslint-disable-next-line no-await-in-loop -- deliberate, see above
    results.push(await runCorpusItem(item, deps));
  }
  return results;
}

export function failureBreakdown(results: readonly CorpusRunResult[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const r of results) {
    if (isIntentFailure(r.outcome)) {
      counts[r.outcome.reason] = (counts[r.outcome.reason] ?? 0) + 1;
    }
  }
  return counts;
}
