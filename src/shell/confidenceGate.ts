import type { IntentFailure, IntentResult, ResolveOutcome } from "@/contracts/intent";
import { isIntentFailure } from "@/contracts/intent";
import { DEFAULT_THRESHOLDS, type ThresholdConfig } from "@/resolver";

/**
 * "Render the confidence gate: high → take the canvas; medium → offer it,
 * do not impose; low → stay on rung one in text; strong runner-up (>0.25) →
 * render the alternate as a visible affordance" (Agent G requirement 5).
 *
 * `DEFAULT_THRESHOLDS` (src/resolver/thresholds.ts) only carries ONE
 * confidence cutoff per question plus the runner-up cutoff — it does not
 * define three separate high/medium/low bands, because deciding what a
 * confidence number means FOR THE UI is explicitly this package's job, not
 * the resolver's (see that file's own doc comment: "Deciding what
 * rung/mode confidence means for the UI... is the composer's job
 * downstream, not the resolver's"). `HIGH_CONFIDENCE` below is this
 * package's placeholder band boundary, in the same spirit as
 * `DEFAULT_THRESHOLDS` itself — not derived from any real curve, and
 * flagged exactly as honestly. Re-derive both together once Agent H's eval
 * harness produces one.
 */
const HIGH_CONFIDENCE = 0.75;

export type GatePrimary = "take" | "offer" | "text";

export interface GateResult {
  primary: GatePrimary;
  /** A strong runner-up MODE (>thresholds.mode.runnerUp, honest default
   *  0.25) — carried regardless of `primary`, since "I am not sure what you
   *  meant" is orthogonal to how confident the top guess is. */
  runnerUp: { mode: string; confidence: number } | null;
}

export type Gate = { kind: "failure"; failure: IntentFailure } | { kind: "result"; result: GateResult };

function strongRunnerUp(intent: IntentResult, thresholds: ThresholdConfig): { mode: string; confidence: number } | null {
  let best: { mode: string; confidence: number } | null = null;
  for (const [mode, p] of Object.entries(intent.mode.probabilities)) {
    if (mode === intent.mode.choice) continue;
    if (p >= thresholds.mode.runnerUp && (best === null || p > best.confidence)) {
      best = { mode, confidence: p };
    }
  }
  return best;
}

/**
 * Maps a `ResolveOutcome` (the resolver's typed union of success/failure —
 * `src/contracts/intent.ts`) to what the shell should DO with it.
 * `IntentFailure` is passed through untouched, not folded into `GateResult`
 * — a failure isn't a confidence band, it's a different kind of thing, and
 * `Docs/composer-shell.md` explains why keeping the two separate here (a
 * discriminated `Gate`, not a `GateResult` with a `"failed"` primary value)
 * turned out to matter once `DegradedState.tsx` had to render it.
 */
export function gate(outcome: ResolveOutcome, thresholds: ThresholdConfig = DEFAULT_THRESHOLDS): Gate {
  if (isIntentFailure(outcome)) return { kind: "failure", failure: outcome };

  const runnerUp = strongRunnerUp(outcome, thresholds);

  // "stay on rung one in text" is what `rung.choice === "text"` already
  // means, independent of how confident `mode` is — the rung question IS
  // "how much interface, if any, does this deserve" (Docs/01-architecture.md).
  if (outcome.rung.choice === "text") {
    return { kind: "result", result: { primary: "text", runnerUp } };
  }

  if (outcome.mode.confidence >= HIGH_CONFIDENCE) {
    return { kind: "result", result: { primary: "take", runnerUp } };
  }
  if (outcome.mode.confidence >= thresholds.mode.confidence) {
    return { kind: "result", result: { primary: "offer", runnerUp } };
  }
  return { kind: "result", result: { primary: "text", runnerUp } };
}
