import type { IntentFailure, IntentResult, ResolveOutcome, ThresholdConfig } from "../contracts/intent";
import { isIntentFailure } from "../contracts/intent";

/**
 * "Render the confidence gate: high -> take the canvas; medium -> offer it,
 * do not impose; low -> stay on rung one in text; strong runner-up (>0.25)
 * -> render the alternate as a visible affordance."
 *
 * Moved from `feature/poc-implementation`'s `src/shell/confidenceGate.ts`,
 * generalized over `I`. Wired into `dino.turn()` at M2
 * (`Docs/06-runtime-design.md`, "The three-rung gate, wired") — M1 built
 * this module, tested it, and left it unused (see `Docs/07-m1-boundary.md`).
 *
 * M2 CHANGE from the M1 shape: the take/offer/text banding now keys off
 * `IntentResult.rung.confidence` (the escalation gate's OWN measured
 * confidence — see `contracts/intent.ts`'s doc comment on `rung`), not
 * `mode.confidence`. `mode` answers "which intent"; `rung` answers "how
 * much interface does this deserve", which is the question this gate is
 * actually banding. The M1 version banded on `mode.confidence` because
 * `principles.escalation` didn't exist yet to band `rung.confidence`
 * against — a placeholder this module's own M1 doc comment flagged as
 * "not derived from any real curve," now replaced with the real thresholds
 * the developer configures.
 *
 * `thresholds.mode.runnerUp` (from the resolver's `ThresholdConfig`) still
 * gates the strong-runner-up-MODE affordance below — that's a different
 * question (which mode is a close second) than the escalation band (how
 * much interface for the top choice), so it keeps its own, separate cutoff.
 */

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

/**
 * `principles.escalation` — the developer's own policy, not a library
 * default: how confident the resolver's `rung` classification must be
 * before dino takes the canvas outright (>= `takeoverMinConfidence`) versus
 * merely offering it (>= `offerMinConfidence`, below that stays on `text`).
 * "Confidence can only suppress, never promote" — even a `rung.choice` of
 * `"takeover"` degrades to `text` below `offerMinConfidence`; nothing ever
 * promotes `text` upward.
 */
export interface EscalationThresholds {
  takeoverMinConfidence: number;
  offerMinConfidence: number;
  /**
   * Developer-supplied example utterances per rung, merged into the rung criteria the
   * classifier reads. The rung vocabulary is fixed; what "a short list" looks like in
   * THIS app is something only the developer knows. Vendor guidance: put boundary
   * cases in the criteria as examples.
   */
  examples?: Partial<Record<"text" | "card" | "takeover", readonly string[]>>;
}

/** Placeholder default, same honesty discipline as `DEFAULT_THRESHOLDS`
 *  above — not derived from a confidence-vs-accuracy curve. Matches the
 *  numbers in the design doc's "developer's first 30 lines" example. */
export const DEFAULT_ESCALATION: EscalationThresholds = {
  takeoverMinConfidence: 0.75,
  offerMinConfidence: 0.5,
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
 *
 * `escalation` is the developer's `principles.escalation` (required config
 * as of M2 — see `server/dino.ts`'s `DinoPrinciples`). `thresholds` stays
 * the resolver's own `ThresholdConfig`, used here ONLY for the runner-up
 * mode cutoff.
 */
export function gate<I extends string = string>(
  outcome: ResolveOutcome<I>,
  escalation: EscalationThresholds = DEFAULT_ESCALATION,
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS,
): Gate<I> {
  if (isIntentFailure(outcome)) return { kind: "failure", failure: outcome };

  const runnerUp = strongRunnerUp(outcome, thresholds);

  // A structural "text" classification always stays text, independent of
  // how confident the rung classification itself was.
  if (outcome.rung.choice === "text") {
    return { kind: "result", result: { primary: "text", runnerUp } };
  }

  if (outcome.rung.confidence >= escalation.takeoverMinConfidence) {
    return { kind: "result", result: { primary: "take", runnerUp } };
  }
  if (outcome.rung.confidence >= escalation.offerMinConfidence) {
    return { kind: "result", result: { primary: "offer", runnerUp } };
  }
  // Below offerMinConfidence: confidence can only suppress, never promote —
  // a classified card/takeover with low rung confidence degrades to text.
  return { kind: "result", result: { primary: "text", runnerUp } };
}
