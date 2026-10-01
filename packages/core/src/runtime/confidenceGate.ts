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

/**
 * DERIVED (M5, 2026-10-01) from the first real confidence-vs-accuracy curve —
 * `@dino/eval`'s `recommendThreshold` over the 228-item pantry corpus's RUNG samples
 * (`examples/pantry/evals/report.md`, n=228, 0 resolver failures): at rung confidence
 * >= 0.65, accuracy was 91.1% (n=192); below 0.65, 25.0% (n=36) — the same kind of
 * cliff the vendor's own 90%/40% example showed (`Docs/02-research.md` § 2). The
 * placeholder this replaced was 0.75, un-evidenced, "matches the numbers in the
 * design doc's illustration" — real data supports a LOWER takeover bar than that
 * guess. `offerMinConfidence` stays 0.5: the curve clears a 70%-accuracy bar already
 * at 0.5 (86.0%, n=207) and `recommendThreshold`'s scanned candidates don't go below
 * 0.5, so there is no evidence here to move it either direction.
 *
 * CAVEAT, carried into the report too: this is rung CLASSIFICATION accuracy against
 * gold labels, not a measurement of whether a "take" FELT right to a user — the
 * resolver README's own stated right way to tune this number. Treat as a first,
 * defensible estimate from the data that exists, not a final tuning.
 *
 * Still config, not a contract — a developer overrides it via `principles.escalation`
 * same as before. RE-DERIVE ON EVERY MODEL VERSION BUMP (jev-1.13.0 is pinned; this
 * number is not guaranteed to hold for jev-1.14.0 or later).
 */
export const DEFAULT_ESCALATION: EscalationThresholds = {
  takeoverMinConfidence: 0.65,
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
