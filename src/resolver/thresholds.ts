/**
 * Thresholds are CONFIGURATION, not constants.
 *
 * Typesafe's own example shows the same question scoring 0.22 as a Noul and
 * 0.99 as a Choice (Docs/02-research.md §2, "No structural invariants") — a
 * threshold tuned on one question type or model version does not transfer to
 * another. Agent H derives real values empirically from a confidence-vs-accuracy
 * curve; what lives here are placeholder defaults so the resolver is runnable
 * before that curve exists, and an injection point so H's numbers can replace
 * them without touching resolver code.
 *
 * The resolver's own use of these is narrow and deliberate: it gates whether a
 * closed-vocabulary slot answer is trusted enough to surface, or nulled out.
 * Deciding what rung/mode confidence means for the UI (take the canvas / offer
 * it / stay on text) is the composer's job downstream, not the resolver's — see
 * Docs/01-architecture.md, "the confidence gate".
 */

/**
 * The shape now lives in `src/contracts/intent.ts`, because it is persisted by
 * the connection store and written by the settings UI — it crosses a boundary,
 * so it is a data contract with a Zod schema rather than a local interface.
 * Re-exported here so existing resolver imports keep working.
 */
import type { ThresholdConfig } from "@/contracts";
export type { QuestionThresholds, ThresholdConfig } from "@/contracts";

/**
 * PLACEHOLDER DEFAULTS — not derived from any confidence-vs-accuracy curve.
 * Re-derive per Docs/resolver.md before trusting these for anything but
 * keeping the resolver runnable pre-eval. Must be re-derived on every model
 * version bump (Docs/02-research.md §2, "Aliases move under you").
 */
export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  mode: { confidence: 0.5, runnerUp: 0.25 },
  rung: { confidence: 0.5, runnerUp: 0.25 },
  continuity: { confidence: 0.5, runnerUp: 0.25 },
  scope: { confidence: 0.5, runnerUp: 0.25 },
  slots: { confidence: 0.6, runnerUp: 0.25 },
};
