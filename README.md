# dino

**A framework for intent-driven generative interfaces.**

Most "generative UI" today works like this: a model calls a tool, a card is injected
into the transcript, it scrolls away, it dies. That is a widget, not an interface.

dino is built on a different bet — that the workspace should reconfigure itself around
what you are trying to do, and the conversation should be the control surface for it
rather than the container of it.

## The four principles

1. **Manipulation is prompting.** A click on a generated element emits a structured
   intent event with the same shape as a typed message. One input pipeline, not two.
2. **The composer emits patches, not surfaces.** "Add a column" is a cheap diff, never
   a regeneration.
3. **Generating an interface is a cost, so gate it.** The hard problem is not generating
   UI — it is deciding not to.
4. **The library ratchets.** The model reaches for what exists before it invents. What it
   does invent becomes a reviewed, permanent part of the library.

## Documentation

| Doc | What's in it |
|---|---|
| [`Docs/00-concept.md`](Docs/00-concept.md) | The argument, then the product spec |
| [`Docs/01-architecture.md`](Docs/01-architecture.md) | The stack, the patch model, the component tiers |
| [`Docs/02-research.md`](Docs/02-research.md) | The evidence base, with sources |
| [`Docs/03-design-tokens.md`](Docs/03-design-tokens.md) | Visual language and measured values |
| [`Docs/04-implementation-spec.md`](Docs/04-implementation-spec.md) | Phased build spec for parallel agents |
| [`Docs/decisions/`](Docs/decisions/) | ADRs for the choices that get re-litigated |

## Status

Pre-implementation. Documentation complete; Wave 0 (shared contracts) not yet started.

## Demo domain

A PM/knowledge workspace over **real** data — the Linear API and a local markdown
corpus. No faked integrations. The demo exists to prove the framework primitives are
real; the framework is the deliverable.
