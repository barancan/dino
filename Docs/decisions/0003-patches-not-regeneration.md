# ADR 0003 — Surfaces are amended by patches, never regenerated

**Status:** Accepted · **Date:** 2026-09-29

## Context

The default generative-UI behaviour is to produce a fresh view each turn. It is simpler
to implement and it demos well.

## Decision

Surface state is a **flat component list with ID references** plus a **separate data
model**. The composer emits **patches**. Nothing is ever regenerated wholesale.

## Rationale

EvoGenUI-Bench measured the best of eight models at **74.9% turn pass but 37.3% five-turn
episode completion**. That collapse is mechanical, not a model-quality problem: when each
turn regenerates from scratch, the model must re-derive the whole interface from the
conversation every time, and every re-derivation is a chance to drop a constraint
established three turns ago.

Google's A2UI converged on the same two design decisions after two years in the field —
flat list because it lets a model revise one component without rewriting its ancestors,
and a separate data model because filtering and drilling change *values*, not structure.

## Consequences

- `updateData` is the cheap path and must stay cheap. It may never restructure.
- Every patch is invertible; the reducer returns the inverse. Undo is free, and it is how
  we property-test the engine.
- The surface engine is built **first, with no AI in the loop at all.** If it is not
  solid, nothing above it works.
- Manipulation events become patches directly, without a model round trip — which is what
  makes "manipulation is prompting" affordable.
