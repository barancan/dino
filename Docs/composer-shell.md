# Composer / Shell — the MONITOR vertical slice

**Built per [ADR 0008](decisions/0008-vertical-slice-before-fan-out.md):** one
package, `MONITOR` end to end, resolver → composer → shell → rendered
surface. This is the "discover the boundary by building it, then write it
down" deliverable the ADR requires. Owned paths: `src/composer/`,
`src/shell/`, `app/page.tsx`, `app/layout.tsx`, `app/api/compose/`.

---

## The boundary that emerged

Going in, the working assumption (implicit in the spec's package split) was
that the composer produces surfaces and the shell renders them. That's true,
but it's not where the actual seam turned out to be. Three real boundaries
emerged, and none of them were obvious from the contracts alone:

### 1. The composer never touches MONITOR's cold start

The spec says, almost in passing, "precompute on data change and cache, so
open is instant. Do not generate on page load." Read literally, that's a
performance note. Built literally, it turns out to be an architectural
decision: **the composer is never called for MONITOR's first paint.** The
attention queue is B's deterministic core; there is nothing for a model to
classify or arrange on cold start, and calling `/api/resolve` +
`/api/compose` before the first paint would violate "instant" outright. So
`app/page.tsx` (a Server Component) builds the entire cold-start
`SurfaceState` synchronously from `AttentionItem[]`
(`src/shell/monitorColdStart.ts`) — no model, no Jev, no Anthropic call, not
even an HTTP round trip to this app's own API. The composer's actual job
starts at turn two: a click or an utterance that amends what's already on
screen.

This means the composer/shell contract for MONITOR is narrower than "the
composer produces every surface." It's "the composer produces every
*amendment*, and the shell owns the object it amends." That's a real
asymmetry the two-package spec (Wave 2 as originally sequenced) would not
have surfaced without someone building both sides and noticing the cold
start needed neither.

### 2. Who walks the tree

`ComponentSpec.render(props, ctx)` renders exactly one component's own
output. `SurfaceComponent.children` is a list of `ComponentId`s. Nothing in
`src/contracts/component.ts` or `src/contracts/surface.ts` says who is
responsible for walking `children`, deciding how siblings lay out, or
what a `slot` string even means — because neither Agent A (the reducer)
nor Agent C (the primitives) owns rendering *layout*, only rendering *one
node*.

That responsibility landed in the shell (`SurfaceRenderer.tsx`), by
elimination: A imports no React, C's primitives don't reference each other
or `children` at all. The convention this package settled on — render a
node's own output, then group its `children` by `slot` into named zones
(MONITOR's cold start uses `"needs-you"` and `"status"`; anything else
falls into `"main"`) — is a rendering convention, not a contract addition.
It's recursive, not root-only, because `extend` composition can attach a
new component anywhere in the graph, not only under `root`.

### 3. Where composer failure actually lives

`ComposeOutcome` (`src/contracts/provider.ts`) is a two-member union:
`"patches"` or `"synthesis_needed"`. There is deliberately no
`"not_configured"` or `"provider_unreachable"` variant — and there
shouldn't be one added to that frozen type. Those are HTTP/route-layer
concerns: "which provider is configured" and "did the fetch succeed" are
questions about *this request*, not about what a successful composition
looks like. `ComposeFrame` (`src/composer/frame.ts`) is the wrapper that
carries both — `{ok:true, outcome, final}` for a real `ComposeOutcome`,
`{ok:false, reason, detail}` for everything upstream of ever calling a
model at all. `/api/compose` streams these as newline-delimited JSON,
status 200 throughout, mirroring `/api/resolve`'s existing "failure is a
value, not an exception" discipline into a streaming body where the HTTP
status line necessarily commits before the outcome is known.

---

## What a five-turn MONITOR session actually does to the surface

Walked through concretely, using the cold start built in this slice:

1. **Turn 0 (page load, no model involved).** `app/page.tsx` computes
   `AttentionItem[]`, builds `SurfaceState` directly: `root` is a short
   `Prose` header, with a `RecordList` (the attention queue, `slot:
   "needs-you"`) and four `MetricTile`s (`slot: "status"`) as children.
   `revision: 0`. Every attention item's underlying record is written to
   `data` at its canonical `/packs/<packId>/records/<id>` path with
   `sources`, satisfying the provenance invariant from the first frame, not
   the first patch.
2. **Turn 1: the user clicks a row to focus it.** `RecordList`'s `activate`
   manipulation has a `fastPath` — `dispatchManipulation` finds it, applies
   `{op: "updateData", path: "/ui/focusedRecordId", value: recordId}`
   directly via `history.commit`. No network call. `revision: 1`.
3. **Turn 2: the user types "what's overdue".** No `fastPath` exists for a
   typed utterance — the shell builds an `InputEvent{kind:"utterance"}`,
   posts it to `/api/resolve`. Suppose it resolves `mode: MONITOR,
   confidence: 0.82, continuity: extend`. The gate says `"take"`. The shell
   calls `/api/compose` with the *current* `state` (already at revision 1).
   The composer's prompt includes `continuity: "extend"` and the existing
   surface's component list; its system prompt's rule 3 says prefer
   `updateProps`/additive `addComponent` over teardown. It emits, say, a
   `updateProps` on the `RecordList` narrowing `records` to overdue items,
   plus a new `MetricTile` for "days overdue," added as a further child of
   `root`. `revision: 2`. **The header, the other three metric tiles, and
   `/ui/focusedRecordId` from turn 1 are untouched** — nothing tore down to
   answer this.
4. **Turn 3: an external change arrives** (a poll tick finds a record
   changed). If the user is mid-interaction (hovering, selecting) when the
   patch would apply, `interactionFreeze` holds it; it applies the instant
   they let go, in the order it was queued.
5. **Turn 4: the user clicks a metric tile to focus it.** Another
   `fastPath` (`updateProps: {selected: true}`), no network call, applies on
   top of everything above.

The constraint set from turn 1 (`focusedRecordId`) and turn 2 (the overdue
filter, the new metric tile) are both still live at turn 5. Nothing
regenerated. That's the whole thesis, made concrete rather than asserted.

---

## What surprised us

- **The emit convention was already fully implemented — by C, not by this
  slice.** `Docs/01-architecture.md` documents "the shell passes the
  emitting component's own id back through `payload.componentId`" as
  something G must do. Reading C's actual primitives
  (`RecordList.tsx`/`DeltaList.tsx`/`MetricTile.tsx`/`ProposalCard.tsx`)
  shows every one of them already does `ctx.emit(action, {componentId: id,
  ...})` themselves. The convention isn't "the shell injects an id into the
  payload" — it's "`fastPath(payload, state)` has no id parameter, so the
  *primitive* has always had to put its own id in `payload` for `fastPath`
  to be able to target it, and the shell's only remaining job is to prefer
  that value, or its own closed-over node id, when building
  `InputEvent.componentId`." Worth writing down precisely because the
  architecture doc's phrasing ("the shell passes... back") reads as if the
  shell does work it turns out it doesn't need to do.
- **The real Turbopack constraint.** See "A contract that fought us" below —
  this cost real time and isn't something either spec anticipated, because
  neither `src/contracts/` nor the implementation spec says anything about
  Route Handlers and `"use client"` files interacting badly.
- **The confidence gate needed its own placeholder thresholds.**
  `DEFAULT_THRESHOLDS` (the resolver's) is one confidence cutoff per
  question plus a runner-up cutoff — not three high/medium/low bands. The
  resolver's own doc comment says deciding what a confidence number means
  for the UI is explicitly downstream, not its job. `confidenceGate.ts`'s
  `HIGH_CONFIDENCE = 0.75` is this package's own placeholder, flagged with
  the same honesty `DEFAULT_THRESHOLDS` itself uses — genuinely undecided
  until H's eval harness produces a real curve.
- **`ComposeInput` carries no raw text.** Only the classified `IntentResult`
  crosses from resolver to composer — by design (Jev's closed-vocabulary
  slots, never open extraction), but it means the composer's prompt has
  nothing to quote the user's actual words with. It works from
  `mode`/`rung`/`continuity`/`scope`/`slots` and the records, which is
  enough for MONITOR's narrow amendments but would need slot extraction to
  widen considerably for the other five modes.

## A contract that fought us

**Not a `src/contracts/` change — a real, verified Next.js/Turbopack
constraint with no contract to blame.** Every Tier 1 primitive file
(`src/ui/primitives/*.tsx`, `src/ui/settings/*.tsx`) is `"use client"`.
`src/ui/catalog.ts` imports all fifteen of them to build one
`ComponentCatalog` singleton. That works everywhere in this repo **except**
inside a Next.js Route Handler (`app/api/*/route.ts`): loading that module
tree there — static import or a runtime `await import()`, both tried —
makes a plain, co-located data export (`proseSpec`, not the `Prose`
component itself) come back `undefined` at request time. `catalog.ts`'s own
duplicate-key guard then throws "Duplicate ComponentSpec.type in catalog:
undefined" the moment two or more specs are affected. Reproduced in
isolation with nothing but `import { proseSpec } from
"@/ui/primitives/Prose"` in an otherwise-empty route handler, in both `next
build`'s page-data collection **and** `next dev`'s actual runtime.

`src/ui/**` is not this slice's owned path, and the real structural fix —
splitting each primitive's schema/description from its `"use client"`
render function into a separate, server-safe module — is a change to C's
package, not F's or G's. Flagged here rather than made unilaterally.

The workaround that shipped: `src/composer/monitorCatalogMeta.ts`, a
hand-mirrored `ComponentCatalog` for the six MONITOR-eligible specs (`type`,
`description`, `modes`, `propsSchema` — `render` stubbed, since it's never
called server-side), cross-checked field-for-field against the real catalog
in `monitorCatalogMeta.test.ts` (safe under Vitest/Node, which has no
Turbopack RSC boundary). It's exactly the "two hand-written mirrors that can
drift" shape Wave 0's own convention warns against; the difference is the
drift is a test failure, not a silent divergence. `Shell.tsx` and
`SurfaceRenderer.tsx` (both client components) import the real `catalog`
from `@/ui` directly — the constraint only affects Route Handlers.

**A second, smaller gap found the same way:** `catalog.forMode("MONITOR")`
on the *real* catalog includes `SecretField`, `ConnectionRow`,
`FolderPicker` and `ModelPicker` — the settings-form primitives — because
those four declare `modes: [ALL SIX]` (correct in the sense that a settings
field has no natural "mode," wrong in the sense that it would let a
MONITOR composer's Tier 1 retrieval genuinely select `SecretField` for the
user's canvas). `monitorCatalogMeta.ts` deliberately excludes all four,
by name, with a test asserting the exclusion is exactly this reason (each
excluded type really does declare six modes) — not a silent guess.

## Two other, smaller integration bugs fixed while building this

Both `app/api/resolve/route.ts` and `app/api/packs/_lib/store.ts` (owned by
D and B respectively) were still wired to their own one-off fixture
`CredentialStore`s, each with an explicit comment reading "swap this for the
real store once `src/connections/**` lands... a one-line change." It has
landed; the swap was made (real `credentialStore` singleton from
`@/connections`, imported the same way `app/api/connections/**` already
does). Before this fix, a key saved through `/api/connections` was
permanently invisible to the resolver and both pack adapters — three
separate in-memory/file stores that could never agree, all satisfying the
same `CredentialStore` interface, which is exactly the "semantic gap
invisible to a type audit" ADR 0008 predicts. Both fixes are one-import
swaps, not contract changes, and both are covered by the existing test
suites for those routes (unaffected — they only assert the
still-correct `not_configured` shape with nothing configured).

## What I could not do

- **No `/settings` page.** Agent I builds it in parallel with this slice
  (ADR 0008's stage 2a runs alongside, not before, the vertical slice), so
  it does not exist in this worktree. Every "point at Settings" link is
  correct and resolves to a 404 today — expected, not a bug here.
- **No OpenAI composer implementation.** `ai`/`@ai-sdk/openai` are not
  installed (task scope: install nothing). `createComposerProvider("openai",
  ...)` returns a `ComposerProvider` whose `compose()` throws a typed
  `ComposerProviderError` naming this and pointing at
  `anthropicComposer.ts` as the shape to mirror. The Anthropic path is real
  (`fetch`-based, no SDK) and fully implements every allowlist constraint in
  the spec.
- **No free-text rung-one answer.** When the confidence gate says `"text"`,
  the shell doesn't call the composer at all — there's no `ComposeOutcome`
  variant for "here's a sentence, no patches," and building one was out of
  scope for a MONITOR-only slice. The turn is logged in the transcript rail
  as "handled without changing the canvas," which is honest but not
  satisfying; a real prose-answer path is real future work.
- **Pin and export are visible, not wired** — same treatment this slice
  gives the Wave 3 action port (rendered, honestly disabled, never a
  silently dead button), for the same kind of reason: full pin persistence
  needs a new `app/api/surfaces/**` route outside this slice's owned path,
  and neither pin nor export appears in this task's "what must be true when
  you are done" list.
- **Attention live-sync is poll-based, not push-based**, matching B's own
  change-detection design (a localhost POC has no public webhook callback
  URL). `Shell.tsx` polls every 20s; `attentionCache.ts`'s 10s TTL bounds
  how often a fresh page load recomputes the cold start. Neither is real
  invalidation-on-change.

## What actually got verified, not just written

`npm run typecheck`, `npm run build`, and `npx vitest run` all pass (495
tests). The app was booted for real, twice — once under `next dev`, once
under `next start` against the production build — and both:

- render the ambient onboarding surface (never blank) with nothing
  configured, pointing at `/settings`;
- render a distinct, legible degraded surface when Linear is configured
  with a bad key but Anthropic/Typesafe are not (`linear_unreachable`, not
  the same screen as `no_connections`);
- return a typed `{ok:false, reason:"not_configured"}` frame from
  `/api/compose` and a typed `IntentFailure{reason:"not_configured"}` from
  `/api/resolve` — both 200s, both legible, neither a stack trace.

A component-level integration test
(`src/shell/SurfaceRenderer.integration.test.tsx`) renders the real cold
start through the real Tier 1 catalog and the real surface engine's
`commit`, then fires an actual DOM click through the real
`dispatchManipulation` path and asserts the resulting `updateData` write —
the closest a test file gets to "click it and watch it patch."
