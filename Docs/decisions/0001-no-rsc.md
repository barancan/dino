# ADR 0001 — No AI SDK RSC; use AI SDK UI with typed tool parts

**Status:** Accepted · **Date:** 2026-09-29

## Context

Vercel's `streamUI` / `ai/rsc` is the best-known approach to streaming generated UI, and
it is the first thing anyone reaches for.

## Decision

We do not use it. The client uses `useChat` and iterates `message.parts`, switching on
`part.type` then `part.state`.

## Rationale

Development of AI SDK RSC is **paused**; the docs recommend migrating. The documented
failures are inherent to streaming React trees over server actions, not incidental bugs:

- Stream abortion via server actions is not possible — no clean cancel
- Components remount and flicker on completion
- Multiple suspense boundaries cause crashes
- **Quadratic data transfer** in `createStreamableUI` — each update re-sends the tree
- Closed RSC streams cannot be updated afterwards

The last two are fatal for us specifically: our entire thesis is *amend the surface,
never rebuild it*. A transport that re-sends the tree on every update and cannot update a
closed stream is the opposite of what we are building.

## Consequences

- Tool part states give us streaming partial UI properly: `input-streaming` renders a
  skeleton from partial arguments before any result exists.
- Components are client-side and looked up from a registry, which we want anyway for the
  three-tier model.
- `dynamic-tool` parts are the seam if MCP-provided tools ever need to reach the catalog.
