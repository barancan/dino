# Intent resolver (Agent D)

Owns `src/resolver/**` and `app/api/resolve/route.ts`. Read
[`ADR 0002`](decisions/0002-jev-direct.md) and `Docs/02-research.md` §2 before
changing anything here — this package exists to observe Jev's real failure
rate, and every design choice below is in service of that, not around it.

## What it does

`resolveIntent(event, state, recentIntents, deps) → ResolveOutcome` turns one
`InputEvent` (utterance, manipulation, or ambient — one pipeline, not three)
into either a calibrated `IntentResult` or a typed `IntentFailure`. **Never a
fallback**: a 429, a timeout, a malformed response, or an unconfigured
connection returns `IntentFailure` directly. Nothing retries into another
model or model version, and nothing substitutes a default intent (ADR 0002).

`POST /api/resolve` is the only path to Jev. It always answers **200** with a
`ResolveOutcome` JSON body, whether that outcome succeeded or failed — a 429
from Jev is not turned into a 5xx from us, because `IntentFailure` is a value,
not an exception, and that principle is carried through to the HTTP layer on
purpose. Only a malformed *request* (bad JSON, a body that fails
`inputEventSchema`/`surfaceStateSchema`) gets 400.

## The question map — one batched call

`buildQuestions` (`src/resolver/questions.ts`) builds every question Jev sees
in a single `systemOne` call — mode, rung, continuity, scope, and (when the
surface has components) slot extraction — never serialized into multiple
calls.

| Question | Type | Criteria | Present when |
|---|---|---|---|
| `mode` | Choice | the 6 `MODES` from `src/contracts/surface.ts`, each with a one-line model-facing description | always |
| `rung` | Choice | the 4 `RUNGS` (`text`/`inline`/`card`/`takeover`) | always |
| `continuity` | Choice | the 3 `CONTINUITY` values (`extend`/`replace`/`beside`) | always |
| `scope` | Choice | pack ids derived from `SurfaceState.provenance`, most-referenced first, plus a `none` sentinel | always (falls back to `["none"]` on a null/empty surface) |
| `slot_target` | Choice | the surface's own deduped component types, plus a `none` sentinel | only when `componentTypes.length > 0` |

The projection (`StateProjection`) is sent once, as the request's shared
`state` field — it is not repeated per question. `state` and `questions` are
the only two fields Jev sees; nothing else crosses the wire.

### Why `slots` is closed-set, not open extraction

Jev's own failure-mode page lists **"Generation"** as unsupported: *"not
trained to generate text"*
(https://docs.typesafe.ai/model-jaggedness/jev-1.13). `slots` in
`src/contracts/intent.ts` is typed `Record<string, string | null>`, which
reads like open-vocabulary entity extraction, but Jev has no primitive that
produces one — `noul`, `score`, and `choice` are all it has, and all three are
closed-vocabulary. `slots.target` is therefore always one of the surface's own
`componentTypes` (or `null`), picked by Choice, never an arbitrary string
lifted from the utterance. **This is a design decision the spec left open**,
made because inventing a sixth Jev primitive isn't ours to do.

### Why `scope`'s candidates are derived from provenance, not a pack registry

The resolver doesn't own (and deliberately doesn't import) a capability-pack
registry (`src/contracts/pack.ts` is Agent E/F territory). `scope`'s Choice
candidates come from the only place a pack id already lives on
`SurfaceState`: `provenance[*].packId`, ranked by reference count
(`src/resolver/scope.ts`). **Also a design decision the spec left open.**

### Manipulation → sentence, without the component catalog

`src/contracts/intent.ts` describes the projection's `event` field as *"the
manipulation rendered as a sentence via `ManipulationSpec.describe()`"* — but
`ManipulationSpec` lives in the component catalog (Agent C), which the
resolver does not import. `buildProjection`'s `describeEvent` renders a
generic, catalog-agnostic sentence from the `InputEvent`'s own fields instead
(`"User performed \"{action}\" on component {componentId} with payload
{...}"`). If a caller already has a catalog-described sentence, it can send
it as an `"utterance"` `InputEvent` instead — `buildProjection` doesn't care
which path produced the text. **A third design decision the spec left open**;
revisit once Agent C's catalog exists and a real integration point is clear.

## The state projection — byte budget

`PROJECTION_BYTE_BUDGET = 1024` bytes (`src/resolver/projection.ts`), enforced
by per-field caps (`event` ≤ 320 bytes, ≤ 12 component types at ≤ 32 bytes
each, `activeScope` ≤ 48 bytes, `recentIntents` capped at 3 labels) applied via
`truncateToBytes`, a UTF-8-byte-aware truncator (walks code points, not
indices, so it can't split a multi-byte character and never overshoots the
budget even with emoji/CJK input). `projection.test.ts`'s "byte budget"
describe block asserts this holds under adversarial stress: a 5000+ character
utterance plus emoji repetition, 100 distinct component types, and 50 distinct
pack ids all still serialize under 1024 bytes.

This is nowhere near Jev's actual 32k-token `state` ceiling — the goal was
never "stay under the vendor's limit", it's "nothing unrelated to
mode/rung/continuity/scope survives into the request", per Jev's own
jaggedness page: *"Accuracy falls as the state grows with content unrelated to
the decision. Unrelated detail acts as a distractor."*

## Failure modes — how each one surfaces

`src/resolver/errors.ts` maps every way a Jev call can fail onto
`IntentFailure.reason`. The contract's enum (`rate_limited` / `timeout` /
`invalid_response` / `network` / `not_configured`) is smaller than the SDK's
error taxonomy, so several of these are judgment calls, documented inline in
`errors.ts` and summarized here:

| Cause | SDK error class | `reason` |
|---|---|---|
| No secret in the credential store | *(checked before any call)* | `not_configured` |
| 429 | `RateLimitError` | `rate_limited` |
| Attempt exceeded its timeout | `APITimeoutError` | `timeout` |
| 401 / 403 — key rejected | `AuthenticationError` / `PermissionDeniedError` | `not_configured` — a rejected credential is functionally the same as no credential |
| 2xx body fails our own contract validation | `ResponseValidationError` (ours, thrown from `answers.ts`) | `invalid_response` |
| 5xx | `InternalServerError` | `network` |
| DNS/TLS/dropped body, or caller abort | `APIConnectionError` / `APIUserAbortError` | `network` |
| Any other 4xx (400/404/422) | `APIError` subclass | `invalid_response` — the server rejected our own request shape |

**The SDK's built-in retry is disabled (`retry: { maxRetries: 0 }` in
`jev-client.ts`).** This is the sharpest design decision in the package: the
SDK defaults to 2 automatic retries on 429/5xx/timeout, honoring
`retry-after`. Left on, a 429 that resolves on the SDK's own second attempt
would never reach `resolveIntent`'s catch block at all — it would look like an
ordinary success, at a higher latency. That's the same failure this whole ADR
exists to prevent, one layer further down: **the SDK quietly retrying and
succeeding masks the true 429 rate from the eval harness just as surely as a
model fallback would.** One attempt, one visible outcome, every time. A
caller that wants a retry policy can build one on top of the typed
`IntentFailure` this resolver returns — that decision belongs above this
layer, not hidden inside it.

Every call — success or failure — logs `latencyMs`, `modelVersion`,
`outcome`, `eventKind`, and (failures only) `failureReason` via
`ResolverLogEntry` (`src/resolver/log.ts`). **The projection and the raw
answers are never logged** — both carry user content. `resolve.test.ts`
asserts this directly by feeding a "secret" string through the resolver and
checking the log entries never contain it.

## Re-tuning thresholds

`ThresholdConfig` (`src/resolver/thresholds.ts`) is **configuration, not
constants** — keyed per question (`mode`, `rung`, `continuity`, `scope`,
`slots`), injected via `ResolveDeps.thresholds`, defaulting to
`DEFAULT_THRESHOLDS` if omitted. **`DEFAULT_THRESHOLDS` is a placeholder**,
not derived from any confidence-vs-accuracy curve — it exists only to keep the
resolver runnable before Agent H's real numbers exist.

The resolver's own use of thresholds is narrow: `thresholds.slots.confidence`
gates whether a `slot_target` answer is trusted enough to surface, or nulled
out (`src/resolver/answers.ts`). Deciding what a *mode* or *rung* confidence
means for the UI — take the canvas / offer it / stay on text — is the
composer's job downstream (`Docs/01-architecture.md`, "the confidence gate"),
not the resolver's; the resolver just returns the calibrated distribution and
lets the router decide.

**To re-tune:** build a new `ThresholdConfig` from H's confidence-vs-accuracy
curve (per question, per model version — Typesafe's own example shows the
same question scoring 0.22 as a Noul and 0.99 as a Choice, so thresholds never
transfer across question types, and must be re-derived on every model version
bump) and pass it as `deps.thresholds` to `resolveIntent`. No resolver code
changes.

## CredentialStore — fixture pending Agent E

No live Typesafe key exists yet, so `app/api/resolve/route.ts` uses
`createFixtureCredentialStore()` (`src/resolver/credential-store.fixture.ts`),
constructed with no seed. It starts every connection — including `typesafe` —
fully unconfigured, so **today, every real call through the route correctly
returns `IntentFailure { reason: "not_configured" }`.** That's honest,
expected behavior, not a bug to special-case around: it's the actual state of
the system before Agent E's real, persisted `CredentialStore` lands
(`Docs/04-implementation-spec.md`, "Agent E · Connections and credential
store"). Everything in `src/resolver` is written against the
`CredentialStore` *interface* (`src/contracts/credentials.ts`) only —
swapping the fixture for the real implementation is a one-line import change
in `route.ts`, nothing in `src/resolver`.

The fixture deliberately never reads `process.env` itself, to keep the hard
constraint ("the key comes from `CredentialStore.readSecret`, never
`process.env`") true from both sides of the interface, not just the
resolver's.

## Tests

All under `src/resolver/*.test.ts` (plus one test file testing the route from
inside `src/resolver` so it's picked up by vitest's `src/**/*.test.ts`
include glob — see `route.test.ts`'s header comment). **No test hits the live
API**: every test either injects a fake `caller` (bypassing the SDK
entirely) or a fake `fetch` serving one of the hand-written fixtures in
`src/resolver/fixtures/*.json`, recorded from the documented response shape
(https://docs.typesafe.ai/sdk/javascript), never a real request.

- `projection.test.ts` — projection contents, including the byte-budget
  enforcement test under adversarial input.
- `scope.test.ts`, `questions.test.ts` — the question map itself.
- `answers.test.ts` — response validation and slot threshold-gating.
- `errors.test.ts` — every SDK error class → `IntentFailure.reason` mapping.
- `jev-client.test.ts` — the real `TypeSafeClient`, with `fetch` stubbed to
  serve recorded fixtures; proves retry is really off and the SDK's own
  error classes really propagate.
- `resolve.test.ts` — full orchestration: all three `InputEvent` kinds,
  `not_configured` short-circuiting before any call, model-version pinning,
  and the "never logs content" assertion.
- `injection.test.ts` — the hard constraint: an injected instruction can move
  `mode` (and does, in the recorded fixture, exactly as the vendor documents),
  but the result can never satisfy `actionProposalSchema`.
