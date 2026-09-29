# Scope review — cutting back to the proof

*Written 2026-09-30, after building Waves 0–2b and stepping back.*

## What went wrong

**I specified twelve work packages for a proof of concept.** That is a product plan
wearing a POC's clothes, and nobody caught it because each package was individually
justifiable.

The specific error is more useful than the general one. The objective was **framework
first, demo second** — and I translated "framework" into *breadth*: six modes, two
capability packs, fifteen primitives, two model providers, a three-tier component system
with a synthesis path, an export format, a nine-section eval harness.

That was the wrong translation.

> **A framework claim is proven by the seam, not by the coverage.**

One domain working end to end, plus a clear extension point, proves a framework
generalizes. Six modes do not prove it more; they exercise it more. We already have the
seam — `CapabilityPack`, the component tiers, the catalog, the patch contract. Building
five more modes would have produced confidence about breadth we did not need and delayed
the one question that matters.

Three smaller mistakes followed from the same instinct:

- **Contracts were frozen before anything was built**, and amended three times by
  building. The freeze made the errors cheap, which is good — but the sequencing was
  backwards, and [ADR 0008](decisions/0008-vertical-slice-before-fan-out.md) only caught
  it halfway through.
- **Measurement was built before there was anything to measure.** A 210-item corpus and a
  ten-task report, all running against `not_configured`.
- **Completeness was mistaken for rigor** in places — an eight-factorial palette search is
  lovely work and not what a POC's risk was.

## What the thesis actually requires

The claim is: *a surface that persists and accumulates gets you to an action faster than
doing it by hand.* Testing that needs exactly six things.

| # | Requirement | Status |
|---|---|---|
| 1 | A surface that accumulates across turns, provably | **built** — patch engine, 95.75% covered, fuzz-verified inverses |
| 2 | Manipulation producing patches with no model in the path | **built** — `fastPath`, p95 0.01ms |
| 3 | A gate that declines to generate | **built** — resolver + rung; needs a real curve to tune |
| 4 | Real data, one domain | **built** — Linear pack |
| 5 | **At least two modes**, so accumulation is visible across a change of intent | `MONITOR` only |
| 6 | **One action**, so "turns-to-action" has a numerator | **not built** |

Five and six are the gap. Everything else is done or over-done.

## The cut

**Stop building:**

| Cut | Why |
|---|---|
| Four of six modes | Two prove accumulation across intents. The rest is coverage. |
| The docs/vault pack | Cross-pack merging is a product feature. One real domain proves the seam. |
| Export (J) | The sharpest *demo* of the thesis, and not needed to answer whether it is faster. Defer, do not delete the ADR. |
| Tier 3 synthesis (L) | Was always "earned by observed misses". There are zero observed misses. |
| The OpenAI provider | Claude alone tests the architecture. Keep the registry seam. |
| Four of five triage actions | One reversible action gives the metric a numerator. |
| Threshold controls UI | A config file is sufficient for a POC. The storage now exists; the UI can wait. |
| Cross-model eval comparison | Needs a composer per provider we just cut. |
| Pin / user-facing undo | Invertibility is load-bearing for the live-patch queue. Pinning is a product feature. |

**Keep, even though it is more than a POC needs:** the fifteen primitives, the palette, the
accessibility discipline, the eval harness's confidence-curve machinery. All built, all
sunk cost, all cheap to keep. The instruction is *stop adding*, not *tear out*.

## Remaining work, in full

Two packages, not five.

1. **A second mode — `INVESTIGATE`, drilling from `MONITOR`.** This is the load-bearing
   one: a click on an attention item that deepens the same surface rather than replacing
   it is the thesis in a single gesture.
2. **One action, with the approval gate.** Status change or comment. Gives turns-to-action
   a numerator and proves intent-bubbling end to end.

Then measure, with real credentials connected. Nothing else.

## What has to happen before either

Neither of those is the next step. The next step needs no code at all:

- **A Typesafe key**, so the confidence curve has data. Principle 3 rests on calibration
  being real. If Jev's confidence is not well-separated on a six-mode taxonomy, the design
  changes — and that should be discovered before a second mode assumes it.
- **Linear connected**, so the cold start ranks real issues and someone can say whether
  attention-ranking was the right call.
- **The hand-done baselines, stopwatch-measured.** They are the denominator of the only
  metric that matters, and they are currently an estimate.

## The rule going forward

**Build the next thing that could falsify the thesis. Nothing else.**

Breadth is a product concern. This is not a product yet.
