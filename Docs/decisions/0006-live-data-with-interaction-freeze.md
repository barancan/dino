# ADR 0006 — Surfaces are live everywhere, with interaction freeze

**Status:** Accepted · **Date:** 2026-09-29

## Context

The canvas persists across turns and shows real Linear data. That data changes while you
are looking at it — someone closes three of the issues in your cohort mid-analysis.

## Alternatives considered

- **Snapshot with a "3 changes since" affordance.** Nothing moves while you reason;
  applying the delta is an explicit click. This was the initial recommendation.
- **Mode-dependent** — `MONITOR` live, analysis modes frozen. Arguably the most correct,
  but it is two behaviours and therefore two mental models.
- **Snapshot with manual refresh.** Predictable, and silently stale.

## Decision

**Live everywhere**, with an interaction-safety discipline that is part of the decision,
not a later refinement.

1. **Interaction freeze.** While the user is hovering, selecting, or mid-manipulation,
   incoming patches queue and drain on release. The thing being pointed at never moves
   while it is being pointed at.
2. **Changes are perceptible.** A value that updates is marked as changed rather than
   swapping silently. The user always knows what moved.
3. **Nothing in use disappears.** A component bound to a record that gets closed or
   deleted is flagged as changed, never removed from under the user.
4. **No reordering under an active pointer.** Sort and rank changes defer with the queue.

## Rationale

A tool whose numbers are wrong because it stopped listening is worse than one whose
numbers move. The objection to live data was never liveness — it was the *interaction*
failure of things shifting mid-gesture, and that has known fixes.

There is also an architectural payoff: an external change and a user manipulation become
**the same primitive**. Both are patches against the same surface state. Liveness costs us
no new machinery; it exercises the machinery we already built.

## Consequences

- The shell owns a **patch queue** with a drain policy gated on interaction state.
- Primitives must report interaction begin/end. This is a Tier 1 contract obligation, not
  an optional nicety.
- Data adapters need change detection. For a localhost POC this is polling at a
  configurable interval — webhooks would require a public callback URL.
- The surface engine's patch reducer is now on a hot path it was not originally sized for.
  Its performance budget tightens accordingly.
- **Exported surfaces are frozen** by definition (see [ADR 0007](0007-exportable-surfaces.md)),
  which makes the "as of" timestamp load-bearing rather than decorative.
