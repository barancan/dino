# ADR 0008 — Vertical slice before fan-out, for coupled packages

**Status:** Accepted · **Date:** 2026-09-29

## Context

Wave 1 ran five agents in parallel and merged with zero conflicts. It is tempting to read
that as a validated process and repeat it.

Two things make that the wrong inference.

**Wave 1's packages were genuinely independent.** A patch reducer, some data adapters, a
component catalog, an API client and a file store barely knew each other existed. Wave 2's
do not have that property: the composer and the shell share the patch-streaming boundary
and neither is testable without assuming the other's behaviour, and the shell and the
exporter both render surfaces from the same catalog — two independent renderers is exactly
how they silently diverge.

**The three contract gaps Wave 1 found were all semantic, and none were findable by
audit.** Before freezing Wave 0 we ran a type-reference audit asking *"is every referenced
type defined?"* It found five gaps. Then implementation found three more, and every one of
them had all its types defined:

- `provenance` had no writer — nothing was missing, something was *unreachable*.
- The manipulation description was a layering problem, visible only when implementing
  across a package boundary.
- `ModelOption` generalized one provider's shape into a shared abstraction, visible only
  when a second and third provider had to fit it.

**Structural audits find missing types. Only implementation finds wrong ones.** Wave 2
introduces new contract surface — composer tool schemas, the export bundle format, the
eval report shape — which is precisely where that class of error lives.

## Decision

Split Wave 2 by actual coupling rather than by package boundary.

1. **Fan out I (settings UI) and H (evals) now.** Both are genuinely disjoint and consume
   contracts five implementations have already exercised.
2. **Build one vertical slice as a single package:** `MONITOR` end to end — resolver →
   composer → shell → rendered surface — rather than splitting it across two agents
   negotiating an imagined boundary.
3. **Then fan out** the remaining modes across F and G against a boundary that exists, and
   J last, reusing the render path the slice established instead of inventing a second one.

## Rationale

The slice is also the first moment the thesis becomes clickable. Whether the ambient cold
start actually feels right, and whether a surface survives five turns of amendment, are
questions no unit test answers — and they are the whole claim. Finding out inside one
package is cheaper than discovering it at the seam between two.

Slower on paper. The alternative is specifying a boundary we have not yet had to live
with, which is the mistake this ADR exists to avoid repeating.

## Consequences

- Wave 2's first deliverable is narrow and runnable rather than broad and integrated later.
- F and G stop being separate packages for the slice, and resume being separate after it.
- The composer's tool schemas and the render path are **discovered, then written down** —
  not specified up front and corrected three times.
- If the slice reveals that the composer cannot hold a surface across five turns, we learn
  it before four more packages are built on the assumption that it can.
