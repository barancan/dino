# The resolver

Classifies one `InputEvent` into an `IntentResult<I>` (or a typed
`IntentFailure`) by asking a single, batched `systemOne` question to
Typesafe Jev. This replaces a deleted `Docs/resolver.md`; it lives next to
the code it documents so it doesn't drift the way a top-level doc did.

## The question map

`buildQuestions` (`questions.ts`) sends ONE Jev call per turn with five
parallel `choice` questions (never serialized into separate calls — that's
the whole point of a batched `systemOne` request):

| Question | Candidates come from | Answered by |
|---|---|---|
| `mode` | `intents.criteria` — the developer's own `defineIntents({...})` map | `IntentResult.mode` |
| `rung` | `RUNG_CRITERIA` — fixed, three rungs (`text`/`card`/`takeover`), library-owned (ADR 0009: a rung names what the shell does mechanically, so it can't be developer-defined without every developer reimplementing the gate) | `IntentResult.rung` |
| `continuity` | `CONTINUITY` — fixed (`extend`/`replace`/`beside`) | `IntentResult.continuity` |
| `scope` | `deriveScopeCandidates` (`scope.ts`): the union of every configured tool's `scopes`, plus whatever scopes already have provenance on the current surface, plus the `NO_SCOPE` sentinel | `IntentResult.scope` |
| `slot_target` | every distinct `component.type` already on the surface, plus a `NO_TARGET` sentinel — only asked when the surface has at least one component | `IntentResult.slots.target` |

Every candidate set is CLOSED. Jev has no generation primitive — it can
never lift free text out of an utterance — so `slots` is always one of the
surface's own component types (or `null`), never an arbitrary string. Open
extraction (a literal ingredient name, a due date) is the composer's job,
grounded against fetched records, not the resolver's.

## Why `mode` and `rung` are two separate questions

`mode` answers "which of the developer's intents is this" (`FIND` vs `PLAN`
vs `RESTOCK`, in the pantry example). `rung` answers an orthogonal question:
"how much interface does responding to this deserve" — a `FIND` can be
answered in `text` ("no, you're out of paprika") just as easily as a
`PLAN` can warrant a full `takeover`. Collapsing them into one classification
would force every intent to carry an implicit, undeclared rung; keeping
them separate is what lets `principles.escalation` band on `rung.confidence`
alone (`../../runtime/confidenceGate.ts`), independent of which mode won.

## Scope pre-selection: advisory, not a gate

A confident `scope` (`>= thresholds.scope.confidence`, and not the
`NO_SCOPE` sentinel) narrows the fetch-tool list the composer's bounded
loop is offered that turn, to the tools whose `scopes` include it
(`server/dino.ts`'s `turn()`). A hesitant scope narrows nothing — the
composer still sees every tool. This is the same "confidence can only
suppress, never promote" discipline the escalation gate uses: a wrong guess
here costs the composer an extra tool call, never a missing one.

## Re-deriving thresholds

Everything in `thresholds.ts`'s `DEFAULT_THRESHOLDS` and
`../../runtime/confidenceGate.ts`'s `DEFAULT_ESCALATION` is a **flagged
placeholder**, not a tuned value — both files say so in their own doc
comments, and both will be re-derived once `@dino/eval` (M5) produces a
real confidence-vs-accuracy curve. Until then, a developer who wants
different behavior overrides them directly: `principles.thresholds` (the
resolver's per-question cutoffs) and `principles.escalation`
(`takeoverMinConfidence`/`offerMinConfidence`, the three-rung gate's own
policy) on `createDino()`'s config.

When real data exists, re-derive per **question type** and per **model
version**, never transferred from one to the other:

- Typesafe's own documented example shows the same underlying question
  scoring 0.22 as a `Noul` and 0.99 as a `Choice` — a threshold tuned for
  one question SHAPE does not transfer to another, even within the same
  model version. `mode`/`rung`/`continuity`/`scope`/`slots` each need their
  own curve, not one shared number.
- Jev is pinned (`jev-1.13.0`, not `jev-latest` — ADR 0002): a threshold is
  only as stable as the model version it was measured against. Re-derive on
  every version bump, don't carry the old numbers forward and hope.
- The escalation bands (`takeoverMinConfidence`/`offerMinConfidence`) are a
  SEPARATE curve from the resolver's own `rung.confidence` calibration —
  they answer "given this confidence, what should the PRODUCT do", not
  "how calibrated is the model". Tune them against observed take/offer/text
  outcomes (did a "take" feel right, did an "offer" get accepted), not
  against raw classifier accuracy.

## Failure is a value

`resolveIntent` never throws for an ordinary failure mode (ADR 0002) — a
missing key, a 429, a timeout, or a malformed response all return a typed
`IntentFailure` (`reason`: `not_configured` / `rate_limited` / `timeout` /
`invalid_response` / `network`), not an exception. `mapErrorToFailure`
(`errors.ts`) is the one place that maps whatever the `@typesafe-ai/sdk`
client threw into one of those five reasons. No SDK-level retry
(`maxRetries: 0` on every caller) — a same-model retry quietly succeeding
on attempt two would mask the true failure rate this resolver exists to
surface (ADR 0002's amendment).


## Writing criteria — the rule, from the vendor's own docs

Read on 2026-10-01 after the first live run. Two of their failure modes hit us directly.

**Literal reading** — *"Jev answers the question you wrote, not the one you meant."* The
rung question used to ask "how much interface does this deserve?" of a model that has
never seen our interface; 13 of 14 utterances came back `text`. Their remedy, applied:
*"State the exact condition in the instructions. Put boundary cases in the criteria."* The
question now classifies the **shape of the answer** (one fact → text; a list or small table
→ card; a new layout → takeover).

**Confusable options** — *"When two options are similar and the model keeps confusing
them, describe each one with an object instead of a string. Give it fields for what the
option covers, what belongs to a neighboring option instead, and a few example inputs."*
PLAN/FIND scored 0.42 and 0.46 against each other with string criteria. Both the rung
options and the developer's intents now take `{ what, not_for, examples }`; the field
names are ours, the API reserves none.

Developers supply rung examples through `principles.escalation.examples` — the rung
vocabulary is fixed, but what "a short list" looks like in *their* app is something only
they know. Keep examples **held out** from whatever you evaluate against.
