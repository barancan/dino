/**
 * `@dino/eval` — M5. An evaluation library over a real `Dino<I>` instance: episode
 * runs (multi-turn), per-stage latency, grounding, tiering, resolver degradation and
 * the confidence-vs-accuracy curve machinery (bucketing, per-bucket accuracy, a
 * threshold recommender). Every test in this package runs offline, over the fake
 * transports in `./fakeTransport` — the same "real SDK, fake HTTP" pattern
 * `examples/pantry/dino.turn.integration.test.ts` established. The one place in the
 * whole repo this package's machinery is pointed at real Jev is
 * `examples/pantry/evals`' live eval, gated exactly like `classify.live.test.ts`.
 */
export {
  bucketize,
  recommendThreshold,
  formatBucketTable,
  DEFAULT_BUCKET_EDGES,
  type LabeledPrediction,
  type Bucket,
  type ThresholdRecommendation,
  type RecommendThresholdOptions,
} from "./curve";

export {
  runEpisode,
  runEpisodes,
  type EpisodeTurn,
  type EpisodeScript,
  type TurnResult,
  type EpisodeResult,
  type EpisodeReport,
} from "./episode";

export {
  measureTurnLatency,
  percentiles,
  summarizeLatencies,
  checkBudgets,
  DEFAULT_LATENCY_BUDGETS,
  type StageLatencies,
  type LatencyBudgets,
  type Percentiles,
  type LatencySummary,
  type BudgetCheck,
} from "./latency";

export { checkGrounding, summarizeGrounding, type GroundingViolation, type GroundingReport } from "./grounding";

export { classifyPatchesTier, classifyTurnTier, tierSplit, type ComponentTier, type TierSplit } from "./tiering";

export {
  evalResolverDegradation,
  expectedReason,
  type DegradationMode,
  type DegradationResult,
} from "./degradation";

export { runClassificationEval, type LabeledUtterance, type ClassificationSample, type ClassificationEvalResult, type RunClassificationEvalOptions } from "./classify";

export { renderReport, type EvalReportInput, type CurveReportSection, type EscalationRecommendation } from "./report";

export {
  anthropicToolUseResponse,
  createFakeAnthropicFetch,
  createFakeTypesafeFetch,
  createRateLimitedFetch,
  createHangingFetch,
  createMalformedFetch,
} from "./fakeTransport";
