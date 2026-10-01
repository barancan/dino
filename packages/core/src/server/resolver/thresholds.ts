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
 * `mode.confidence` and `rung.confidence` are now EVIDENCED (M5, 2026-10-01) —
 * `@dino/eval`'s `recommendThreshold` over the 228-item pantry corpus
 * (`examples/pantry/evals/report.md`) recommended 0.5 for both, against gold mode and
 * rung labels: mode accuracy at >= 0.5 was 92.4% (n=224) vs 75.0% below (n=4); rung
 * accuracy at >= 0.5 was 86.0% (n=207) vs 28.6% below (n=21). The placeholder's own
 * guess (0.5) held up — no change made, but it is no longer an unvalidated number.
 *
 * `continuity`, `scope` and `slots` remain PLACEHOLDER — the corpus has no gold label
 * for any of the three (`Docs/06-runtime-design.md`'s M5 row: "gold labels for mode
 * and rung"), so there is no curve to derive them from yet. `runnerUp` (all five
 * questions) is likewise unevidenced — it answers a different question ("is there a
 * strong second guess") this corpus's grading doesn't cover.
 *
 * Must be re-derived on every model version bump (jev-1.13.0 is pinned).
 */
export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  mode: { confidence: 0.5, runnerUp: 0.25 },
  rung: { confidence: 0.5, runnerUp: 0.25 },
  continuity: { confidence: 0.5, runnerUp: 0.25 },
  scope: { confidence: 0.5, runnerUp: 0.25 },
  slots: { confidence: 0.6, runnerUp: 0.25 },
};
