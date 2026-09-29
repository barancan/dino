# ADR 0007 — Surfaces export as self-contained interactive HTML

**Status:** Accepted · **Date:** 2026-09-29

## Context

A PM who builds a useful view needs to send it to someone who does not have dino.

## Decision

Any surface exports to **a single self-contained HTML file** that opens anywhere, with no
network, no key, and no dino install.

It carries the **frozen surface state, full provenance, and an explicit "as of"
timestamp** — and it stays **interactive** for everything that does not need a model.
Filter, sort, expand and drill all keep working. Anything requiring the resolver or the
composer does not appear.

## Rationale

**This is the sharpest available proof of the thesis.** If a generated surface still works
when you send it to someone, it was an interface. If it only survives as a screenshot, it
was always a picture. Export is the test the architecture either passes or fails in
public.

**It is nearly free, and that fact is itself a validation.** Surface state is data,
primitives are pure functions, `fastPath` is already `(payload, state) → patches`, and the
reducer has no dependencies. An export is those four things in one file. Had we chosen
regenerate-per-turn or server-rendered trees, this feature would be impossible rather than
cheap.

**Provenance makes it a work artifact rather than an assertion.** A colleague can check
any number on the page. An export without traceable sources is unfalsifiable, which is a
strange property for something you send a stakeholder.

## Consequences

- The bundle is **tree-shaken to the component types actually present** in the surface —
  not the whole catalog.
- **Fonts must be subset and inlined**, or fall back to a system stack. The app loads Inter
  Variable from a CDN; an export that phones home is not self-contained.
- **Provenance links degrade honestly.** Linear URLs resolve for anyone with access. Local
  vault paths do not resolve for a recipient and must be shown as labelled references, not
  as broken links pretending to work.
- **Export discloses its contents before writing.** The user sees how many records and
  which sources are about to leave the machine, and confirms. Same consent primitive as
  actions: the system proposes, the user approves.
- An export is a file containing real work data. It is as confidential as wherever it is
  sent, and the product should not imply otherwise.
- Size budget: a few MB. If a surface cannot export inside it, that is a signal the surface
  is carrying too much data to be readable anyway.
