# @dino/eval

## 0.1.0

### Minor Changes

- Add `@dino/eval`: an evaluation library over a real `Dino` instance. Episode
  runner for multi-turn scripted sessions (per-turn AND per-episode success
  rates, reported separately); per-stage latency against a budget (resolution
  p95 < 400ms); grounding checks (every rendered value traces to a
  `SourceRef`); T1/T2/T3 component tiering (T3 is 0 by construction — Tier 3
  synthesis is deferred); resolver degradation (429/timeout/malformed, each a
  typed `IntentFailure`, never a throw); and confidence-vs-accuracy curve
  machinery — bucketing, per-bucket accuracy, and a threshold recommender —
  unit-tested against the vendor's own synthetic 90%/40% curve. Every test in
  the package runs offline, over a fake transport.
  
  First publishable release.

### Patch Changes

- Updated dependencies
  - @dino/core@0.1.0
