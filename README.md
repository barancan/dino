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
| [`Docs/04-implementation-spec.md`](Docs/04-implementation-spec.md) | Full build spec — partly superseded, read the scope review first |
| [`Docs/05-scope-review.md`](Docs/05-scope-review.md) | What was over-built, what got cut, what is actually left |
| [`Docs/decisions/`](Docs/decisions/) | Seven ADRs for the choices that get re-litigated |

## What the POC is

**A working PM tool, not a scripted demo.** Point it at your real Linear and your real
documents, and whatever the task is that day — refining an issue, planning a sprint,
chasing an open question — it composes an interface fit for *that* task and gets you to
an action faster than doing it by hand.

A demo proves a narrative lands. A tool has to hold up against whatever you throw at it,
which is the only evidence the primitives generalize.

- **A home page that morphs.** Opens on what needs you and where things stand, ranked by
  deterministic rules — no model decides what matters in your morning — and actionable in
  place.
- **A settings tab.** Link Linear, Claude, OpenAI, the Jev key and your local vault
  directory. See *Configuration* below.
- **Live surfaces.** Real data moves and the canvas moves with it — except whatever you
  are currently touching, which never moves while you are touching it.
- **Pin what's worth keeping.** Surfaces are disposable by default; pinning makes one
  durable. What gets pinned tells us what deserves to become a built feature.
- **Export to a single HTML file.** Frozen state, full provenance, an explicit "as of",
  and still interactive — filter, sort, drill — with no network, no key and no dino
  install. Send it to anyone.

> Export is not a convenience feature. **If a generated surface still works when you send
> it to someone, it was an interface. If it only survives as a screenshot, it was always
> a picture.**

## How we know it works

Headline metric is **turns-to-action, benchmarked against doing the same task by hand in
Linear.** Episode completion is the integrity check — fast and wrong is not the goal.

## Status

**Design and research, on `main`. A working implementation exists on
[`feature/poc-implementation`](../../tree/feature/poc-implementation)** — 599 tests, the
app boots, one mode (`MONITOR`) works end to end including live data, interaction freeze
and a five-turn surface that amends rather than rebuilds.

It is on a branch rather than here because the build outran the proof: twelve work
packages is a product plan, not a proof of concept. `main` carries the design and
everything we learned building it, while the scope gets cut back to what actually tests
the thesis. See [`Docs/05-scope-review.md`](Docs/05-scope-review.md).

## Configuration

Connections are set up **in the app**, on the settings page — Anthropic, OpenAI,
Typesafe, Linear, and the local document corpus. Environment variables are optional
bootstrap only, read once to seed an empty store.

Two rules the implementation holds to:

- **Secrets are write-only through every API.** A read returns presence, a masked suffix
  and health — never a key. There is no reveal affordance because there is no endpoint
  that could serve one.
- **Nothing is indexed that you did not explicitly choose.** The document corpus has no
  default root and no default folder allowlist. Until you pick folders, it indexes
  nothing.

See [ADR 0005](Docs/decisions/0005-runtime-connections.md) for the threat model,
including the hard localhost-only boundary.
