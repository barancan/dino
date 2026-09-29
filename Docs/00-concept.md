# dino — Concept

*Part I is the argument. Part II is the specification. Read Part I if you need to be
convinced; read Part II if you need to build it.*

---

# Part I — The argument

## The transcript is a log, not a workspace

A chat transcript is a record of work that already happened. That is a useful object.
It is not the object you do the work *in*.

Yet the entire industry has settled on putting the work inside the log. You ask a
question, an answer appears, it scrolls upward, and the thing you were building —
the comparison, the investigation, the draft — exists only as a sequence of fragments
separated by your own questions. To return to it, you scroll. To change it, you
re-describe it from the beginning.

The critique is not that chat interfaces are ugly. It is that **a transcript has
history where an interface has memory**, and those are different things. History is
what was said. Memory is what is still true. You cannot manipulate history, only reread
it.

## "Generative UI" as currently shipped does not fix this

The industry's answer has been to make the fragments prettier. A model calls a tool, a
card renders inside the message, and the card is genuinely nicer than a paragraph. But
it is still inside the log. It still scrolls away. It still cannot be amended, only
replaced by a new card further down.

That is a widget. Widgets are good. They are not interfaces.

## The number

EvoGenUI-Bench (EMNLP 2026) ran 150 five-turn generative-UI tasks in a real browser,
grading against screenshots, DOM state, and runtime logs. Across eight models, the best
result was:

> **74.9% turn pass rate. 37.3% episode completion.**

Three quarters of individual turns succeed. Barely a third of five-turn sessions do.

Every generative-UI demo you have seen is turn one. Turn one is the part that works.
Products do not live in turn one — they live in turn five, when you have refined the
question four times and want the thing on screen to have kept up.

## The diagnosis: regeneration

That collapse is not a model-quality problem that scale will fix. It is mechanical.

When each turn regenerates the view from scratch, the model has no object to hold. It
must re-derive the entire interface from the conversation every time, and every
re-derivation is a fresh opportunity to drop a constraint you established three turns
ago. Errors do not stay put; they compound. The interface flickers, reflows, and
quietly forgets.

You cannot build something with a tool that reconstructs itself from your description
each time you touch it.

## So give it an object

**A surface with identity and state, amended by patches.**

Not a new view per turn — one view that accumulates. "Add a column" is a diff.
"Filter to the last 60 days" changes values without restructuring anything. The
constraint you set in turn one is still there in turn five because nothing ever tore
it down.

This is the whole architecture, and everything else follows from it.

## And then the click has to mean something

Once the surface persists, a question arises that transcript-shaped products never have
to answer: what happens when you touch it?

Our answer: **manipulation is prompting.** A click on a generated element emits a
structured intent event with the same shape as a typed message. Dragging a filter is a
sentence. Expanding a row is a follow-up question.

This is not a flourish. It has three consequences that matter more than it sounds:

- **One input pipeline, not two.** There is no separate "UI event" system racing a
  "chat" system for authority over the same state.
- **Most interactions never reach a frontier model.** A click resolves to a known
  intent and patches the data model in tens of milliseconds. You pay for reasoning when
  you need reasoning.
- **Pointing is more precise than typing.** You will never describe "that cluster, the
  one in March" as accurately as you can click it.

Shopify arrived at the same primitive from the commerce side and named it
*intent-bubbling*: the widget never mutates state, it proposes an intent, the agent
mediates, the user approves. We adopt the name and the discipline.

## The discipline is restraint

The seductive failure mode here is generating an interface for everything. An interface
costs latency, costs a context switch, and costs trust when it is wrong — and a wrong
interface is *in your way* in a way a wrong paragraph never is. You can ignore a bad
sentence. You have to fight a bad screen.

So the system has a ladder — `text → inline affordance → card → canvas takeover` — and
most turns stay on the bottom rung.

**The hard engineering problem is not generating UI. It is deciding not to.**

We do not solve this with heuristics. We solve it with a calibrated confidence signal
from a model trained so that outcomes assigned 0.2 happen about 20% of the time. High
confidence takes the canvas; medium offers it; low answers in text. And a strong
runner-up intent becomes a visible affordance — the honest, renderable version of
*"I am not sure what you meant."*

## The library ratchets

The last principle is the one that makes this a framework rather than an app.

The model reaches for what exists before it invents. When something genuinely cannot be
built from the existing pieces, the model composes a new one — and that component is a
*proposal*, reviewed and promoted into the permanent library, not a disposable artifact
that vanishes with the session.

The consequence: **runtime generation becomes the discovery mechanism for what deserves
to be hand-built.** The system's need to generate declines as it is used. Every
promotion makes the next invention less likely.

A framework that does not get better as people use it is not a framework. It is a
wrapper.

## What we are claiming

Not that chat is dead. The text box is the most flexible input ever built for
expressing something you cannot point at, and we keep it a keystroke away on every
screen.

We are claiming that **the transcript is the wrong container for the result**, and that
the fix is not a prettier card. It is a surface that persists, accumulates, and answers
to your hands as readily as to your sentences.

---

# Part II — Specification

## Scope

The deliverable is a **framework**: a set of primitives other teams and agents can point
at their own domain.

The POC is **a working PM tool, not a scripted demo.** You point it at your real Linear
and your real documents, and whatever the task is that day — refining an issue, planning
a sprint, chasing down an open question — it composes an interface fit for *that* task
and gets you to an action faster than doing it by hand.

That distinction matters more than it sounds. A demo proves a narrative lands. A tool has
to hold up against whatever you throw at it, which is the only evidence that the
primitives generalize. There is no happy path to rehearse.

## The four principles

| # | Principle | Mechanism |
|---|---|---|
| 1 | **Manipulation is prompting** | Click events and typed text enter one pipeline as structured intents |
| 2 | **Patches, not surfaces** | Flat component list + separate data model; the composer emits diffs |
| 3 | **Gate the generation** | Escalation ladder, gated by calibrated confidence rather than heuristics |
| 4 | **The library ratchets** | Three-tier component model; synthesis is promoted, not discarded |

## Intent taxonomy

Six modes. Each has a fixed layout grammar and a component vocabulary. The model picks
a mode and fills a schema — **it never invents a layout.**

| Mode | Trigger shape | Surface |
|---|---|---|
| `LOCATE` | "where is X", "show me the Y spec" | **Rung one — minimal or no UI.** Deliberately the cheapest path. |
| `MONITOR` | "what changed", ambient cold start | Delta list, timeline, status rollup |
| `INVESTIGATE` | "why did X", drill from a MONITOR element | Timeline + correlated evidence + source trace |
| `COMPARE` | "X vs Y", "which of these" | Aligned attribute matrix, cohort split |
| `SYNTHESIZE` | "pull together", "what do we know about" | Grouped evidence with provenance per claim |
| `DRAFT` | "write the update", "draft the spec section" | Editable artifact + source panel |

**`DECIDE` is deliberately not a mode.** A decision is `COMPARE` plus an approval
affordance. Keeping consequence out of the mode vocabulary means no intent
classification can ever, by itself, cause an effect.

## The interaction model

- **Never a blank box.** Cold start is ambient: the workspace opens already composed,
  showing what needs you and where things stand — close enough to act from.
- **The canvas persists and accumulates.** Twenty minutes in you have one artifact you
  built together, not fourteen answers you scrolled past.
- **Chat is demoted from container to instrument.** Always reachable, one keystroke,
  never the only way in.
- **Always a drop to raw text.** The escape hatch is a feature, not an admission.
- **The surface is live.** Real data moves and the canvas moves with it. What never moves
  is the thing you are currently touching — patches queue while you interact and drain
  when you let go. See [ADR 0006](decisions/0006-live-data-with-interaction-freeze.md).
- **Surfaces are disposable, until you keep one.** Most are thinking, not filing. Pinning
  makes one durable — and what gets pinned is the clearest signal we have about what
  deserves to become a built feature.

## Export is the proof

Any surface exports to a **single self-contained HTML file**: frozen state, full
provenance, an explicit "as of" time, and no network, no key and no dino install
required. It stays interactive for everything that does not need a model — filter, sort,
expand, drill.

This is not a convenience feature. It is the sharpest test the thesis has:

> **If a generated surface still works when you send it to someone, it was an interface.
> If it only survives as a screenshot, it was always a picture.**

It is also nearly free, and *that* is the validation. Surface state is data, primitives
are pure, `fastPath` is already `(payload, state) → patches`, and the reducer has no
dependencies. An export is those four things in one file. Under regenerate-per-turn or
server-streamed trees it would be impossible rather than cheap.

## Invariants

These are inherited from the `taxfix-assistant` POC, which got them right, and are
enforced by structure rather than convention.

1. The deterministic core imports no React, no provider SDK, no storage client.
2. Every model output passes a Zod gate before it can touch surface state.
3. The model classifies, extracts, and arranges. **It never decides anything material.**
4. Citations resolve against a closed allowlist. An unknown source id is dropped, not
   rendered — hallucinated provenance is impossible by construction.
5. Model confidence can only ever *suppress*. It never promotes.
6. Widgets propose; the user approves. This applies to side effects **and** to library
   growth — one consent mechanism, two kinds of object.

## What we deliberately refuse

- **No surface-level code generation.** We never regenerate a whole view as code.
  Google's own writeup admits minute-scale latency; production reports put full-page
  HTML regeneration at ~220k tokens per session. Component synthesis is a rare, scoped
  exception — never the default path.
- **No prompted accessibility.** A W4A '26 study found that adding explicit
  accessibility requirements to generation prompts *decreased* WCAG compliance.
  Accessibility lives in hand-authored primitives; synthesized components inherit it
  because they may only compose those primitives.
- **No faked integrations.** Real Linear API, real local documents, or it does not ship
  in the demo.
- **No direct writes.** Nothing the model proposes takes effect without explicit consent.
- **No silent fallbacks.** When a dependency fails, the product degrades visibly rather
  than papering over it. We would rather see the failure than hide it — and the system
  never switches provider on its own.
- **No reading a secret back out, and no indexing by default.** Credentials are
  write-only through every API; the document corpus has no default root and no default
  folder allowlist. The safe failure is indexing nothing.

## Success criteria

**Headline: turns-to-action, benchmarked against doing the same task by hand in Linear.**
The product's claim is that it gets you to an action faster. That is a measurable claim,
and it should be the number we live or die by.

**Integrity check: episode completion, not turn pass rate.** Fast and wrong is not the
goal, and the 74.9%→37.3% collapse is what the architecture exists to defend against.
Speed without this number means nothing.

**Long-run health: synthesis rate should trend toward zero** per domain as the library
ratchets. If it does not, the catalog is wrong somewhere we can point at.

**Breadth, reported but not optimized:** how many distinct real PM tasks produce a usable
interface at all. A framework claim is a breadth claim — but breadth alone would score
well on twenty mediocre surfaces, so it is context for the numbers above, never a
substitute for them.
