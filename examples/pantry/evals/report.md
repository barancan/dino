# Confidence-vs-accuracy report

Generated 2026-10-01T17:55:16.141Z · model `jev-1.13.0` · n=228

## mode

| range | n | correct | accuracy |
|---|---|---|---|
| 0.00–0.10 | 0 | 0 | — |
| 0.10–0.20 | 0 | 0 | — |
| 0.20–0.30 | 1 | 1 | 100.0% |
| 0.30–0.40 | 2 | 1 | 50.0% |
| 0.40–0.50 | 1 | 1 | 100.0% |
| 0.50–0.60 | 4 | 3 | 75.0% |
| 0.60–0.70 | 2 | 1 | 50.0% |
| 0.70–0.80 | 1 | 0 | 0.0% |
| 0.80–0.90 | 3 | 3 | 100.0% |
| 0.90–1.00 | 214 | 200 | 93.5% |

Recommended threshold: **0.5**. lowest scanned threshold (>= 0.5) whose slice clears 85% accuracy on n >= 11. At/above: n=224, accuracy=92.4%. Below: n=4, accuracy=75.0%.

## rung

| range | n | correct | accuracy |
|---|---|---|---|
| 0.00–0.10 | 0 | 0 | — |
| 0.10–0.20 | 3 | 2 | 66.7% |
| 0.20–0.30 | 1 | 0 | 0.0% |
| 0.30–0.40 | 8 | 2 | 25.0% |
| 0.40–0.50 | 9 | 2 | 22.2% |
| 0.50–0.60 | 7 | 2 | 28.6% |
| 0.60–0.70 | 16 | 6 | 37.5% |
| 0.70–0.80 | 11 | 9 | 81.8% |
| 0.80–0.90 | 23 | 21 | 91.3% |
| 0.90–1.00 | 150 | 140 | 93.3% |

Recommended threshold: **0.5**. lowest scanned threshold (>= 0.5) whose slice clears 85% accuracy on n >= 11. At/above: n=207, accuracy=86.0%. Below: n=21, accuracy=28.6%.

## Recommended `DEFAULT_ESCALATION`

`takeoverMinConfidence: 0.65`, `offerMinConfidence: 0.5`

takeoverMinConfidence=0.65: above n=192 acc=91.1%, below n=36 acc=25.0% offerMinConfidence=0.5: above n=207 acc=86.0%, below n=21 acc=28.6% CAVEAT: derived from rung CLASSIFICATION accuracy against gold labels, not from observed take/offer/text outcomes (the resolver README's own recommended evidence for this specific number) — no human judgment of outcome quality exists in this corpus. Treat as a first, defensible estimate, not a final tuning.

## Scope distribution

| scope | count | share |
|---|---|---|
| pantry | 135 | 59.2% |
| none | 77 | 33.8% |
| recipes | 16 | 7.0% |

## Latency

p50=279ms p95=383ms (n=228)

## Notes

- n=228 (corpus has 228 items; call cap is 300) — scope accuracy not reported: the corpus carries gold labels for mode and rung only, per the milestone's own scope; only the scope CHOICE distribution is reported.
- Before/after scope-description comparison (task #22) not run in the same pass: 2x228 calls would exceed the 300-call cap. This report reflects the AFTER state (scope criteria built from tool descriptions) only.
- 0 of 228 resolve() calls failed (typed IntentFailure, never a throw).
