import type { IntentFailure, IntentResult, ResolveOutcome, ThresholdConfig } from "../contracts/intent";
import { isIntentFailure } from "../contracts/intent";

/**
 * "Render the confidence gate: high -> take the canvas; medium -> offer it,
 * do not impose; low -> stay on rung one in text; strong runner-up (>0.25)
 * -> render the alternate as a visible affordance."
 *
 * Moved from `feature/poc-implementation`'s `src/shell/confidenceGate.ts`,
 * generalized over `I`. The resolver's `ThresholdConfig` only carries ONE
 * confidence cutoff per question plus the runner-up cutoff — it does not
 * define three separate high/medium/low bands, because deciding what a
 * confidence number means FOR THE UI is this package's job, not the
 * resolver's. `HIGH_CONFIDENCE` below is this module's own placeholder band
 * boundary, in the same honestly-flagged spirit as the resolver's own
 * `DEFAULT_THRESHOLDS` (`server/resolver/thresholds.ts`) — not derived from
 * any real curve. Re-derive both together once `@dino/eval` (M5) produces
 * one.
 *
 * NOT wired into `dino.turn()` for M1 — the 3-rung gate POLICY (deciding
 * take/offer/text and enforcing the `card` restriction) is explicitly out
 * of scope until M2 (`Docs/06-runtime-design.md` milestone table). This
 * module exists, tested, and unused by the M1 turn loop, which always
 * applies patches directly — the seam the design calls for is kept, not
 * built on top of yet.
 */
const HIGH_CONFIDENCE = 0.75;

/** Duplicated from `server/resolver/thresholds.ts`'s `DEFAULT_THRESHOLDS` —
 *  intentionally: this module lives at the isomorphic root and must not
 *  import from `./server`, so it carries its own placeholder default rather
 *  than reaching across the client/server seam for a few numbers. Both are
 *  flagged non-authoritative in the same way; see `Docs/07-m1-boundary.md`. */
export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  mode: { confidence: 0.5, runnerUp: 0.25 },
  rung: { confidence: 0.5, runnerUp: 0.25 },
  continuity: { confidence: 0.5, runnerUp: 0.25 },
  scope: { confidence: 0.5, runnerUp: 0.25 },
  slots: { confidence: 0.6, runnerUp: 0.25 },
};

export type GatePrimary = "take" | "offer" | "text";

export interface GateResult<I extends string = string> {
  primary: GatePrimary;
  /** A strong runner-up MODE (>thresholds.mode.runnerUp, honest default
   *  0.25) — carried regardless of `primary`, since "I am not sure what you
   *  meant" is orthogonal to how confident the top guess is. */
  runnerUp: { mode: I; confidence: number } | null;
}

export type Gate<I extends string = string> =
  | { kind: "failure"; failure: IntentFailure }
  | { kind: "result"; result: GateResult<I> };

function strongRunnerUp<I extends string>(intent: IntentResult<I>, thresholds: ThresholdConfig): { mode: I; confidence: number } | null {
  let best: { mode: I; confidence: number } | null = null;
  for (const [mode, p] of Object.entries(intent.mode.probabilities) as [I, number][]) {
    if (mode === intent.mode.choice) continue;
    if (p >= thresholds.mode.runnerUp && (best === null || p > best.confidence)) {
      best = { mode, confidence: p };
    }
  }
  return best;
}

/**
 * Maps a `ResolveOutcome` to what the caller should DO with it.
 * `IntentFailure` is passed through untouched, not folded into `GateResult`
 * — a failure isn't a confidence band, it's a different kind of thing.
 */
export function gate<I extends string = string>(
  outcome: ResolveOutcome<I>,
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS,
): Gate<I> {
  if (isIntentFailure(outcome)) return { kind: "failure", failure: outcome };

  const runnerUp = strongRunnerUp(outcome, thresholds);

  // "stay on rung one in text" is what `rung.choice === "text"` already
  // means, independent of how confident `mode` is.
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
