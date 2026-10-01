# @dino/core

## 0.1.0

### Minor Changes

- Resolver's `scope` classification question now builds `{ what }` criteria
  from the descriptions of the tools that declare each scope, instead of
  sending bare scope labels — the same literal-reading fix the M4 live gate
  check applied to the rung question. `buildQuestions()` takes an additional
  `tools` parameter (optional, defaults to `[]`, so existing callers keep
  compiling).
  
  `DEFAULT_ESCALATION.takeoverMinConfidence` moves from the un-evidenced
  placeholder 0.75 to 0.65, derived from the first real confidence-vs-accuracy
  curve (`@dino/eval` run against 228 held-out, labeled utterances through
  real Jev — see `examples/pantry/evals/report.md`): rung-classification
  accuracy was 91.1% at confidence >= 0.65 (n=192) versus 25.0% below (n=36).
  `offerMinConfidence` stays 0.5 — no evidence to move it. `DEFAULT_THRESHOLDS`'
  `mode.confidence`/`rung.confidence` (0.5 each) are unchanged but now
  evidenced by the same run rather than being a guess. Both remain
  configuration, not contracts, and both are flagged for re-derivation on every
  Jev version bump.
  
  First publishable release.
