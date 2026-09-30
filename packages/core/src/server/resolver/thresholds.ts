/**
 * Thresholds are CONFIGURATION, not constants.
 *
 * Typesafe's own example shows the same question scoring 0.22 as a Noul and
 * 0.99 as a Choice — a threshold tuned on one question type or model
 * version does not transfer to another. `@dino/eval` (M5) derives real
 * values empirically from a confidence-vs-accuracy curve; what lives here
 * are placeholder defaults so the resolver is runnable before that curve
 * exists.
 *
 * Moved from `feature/poc-implementation`'s `src/resolver/thresholds.ts`.
 * `ThresholdConfig`/`QuestionThresholds` live in `../../contracts/intent.ts`
 * because they cross the client/server boundary as data; re-exported here
 * so resolver code keeps importing from one place.
 */
import type { ThresholdConfig } from "../../contracts/intent";
export type { ThresholdConfig, QuestionThresholds } from "../../contracts/intent";

/**
 * PLACEHOLDER DEFAULTS — not derived from any confidence-vs-accuracy curve.
 * Must be re-derived on every model version bump.
 */
export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  mode: { confidence: 0.5, runnerUp: 0.25 },
  rung: { confidence: 0.5, runnerUp: 0.25 },
  continuity: { confidence: 0.5, runnerUp: 0.25 },
  scope: { confidence: 0.5, runnerUp: 0.25 },
  slots: { confidence: 0.6, runnerUp: 0.25 },
};
