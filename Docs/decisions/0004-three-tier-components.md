# ADR 0004 — Three-tier component model; synthesis is promoted, not discarded

**Status:** Accepted · **Date:** 2026-09-29

## Context

Two standard options, both unsatisfying:

- **Fixed registry.** Safe, accessible, testable — but the model can never express
  anything we did not anticipate, and catalog growth is linear developer work.
- **Free code generation.** Unbounded — but minute-scale latency, no design-system
  consistency, and measurably inaccessible output.

## Decision

Three tiers, tried strictly in order. **The model must never imagine a component from
scratch when one already fits.**

1. **Match** — retrieval over the hand-authored catalog, selected by a Jev `Choice`.
2. **Extend** — configure and compose existing primitives through deliberately wide,
   schema-constrained prop surfaces.
3. **Synthesize** — only on a genuine miss. The generated component **may only import
   Tier 1 primitives**, must declare a Zod prop schema, runs sandboxed and provisional,
   and is **promoted into the permanent library by human approval.**

## Rationale

The primitive-imports-only constraint is what makes Tier 3 safe: accessibility, theming
and keyboard behaviour survive generation because the generated code composes components
that already have them. This directly answers the W4A '26 finding that **prompting for
accessibility makes it worse.**

Promotion reuses the approval mechanism we already need for side effects — the agent
proposes, the human disposes. One consent primitive, two kinds of object.

The trigger is calibrated, not guessed: low Jev confidence on the Tier 1 match *with no
strong runner-up* is the evidence that nothing in the catalog fits.

## Consequences

- **The library ratchets.** Every promotion makes the next synthesis less likely.
  Runtime generation becomes the discovery mechanism for what deserves to be hand-built.
- **Synthesis rate is a health metric that should trend toward zero** per domain. A
  persistent rate in one area means a Tier 1 prop surface is too narrow — actionable,
  not mysterious.
- When a synthesis request recurs, the correct fix is almost always to widen a Tier 1
  prop surface, not to accept the Tier 3 component.
- Tier 3 is built **last**, after the system is usable at tiers 1–2, so the exception is
  earned by observed misses rather than assumed.
