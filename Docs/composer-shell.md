# Composer / Shell — the MONITOR vertical slice

**Built per [ADR 0008](decisions/0008-vertical-slice-before-fan-out.md):** one
package, `MONITOR` end to end, resolver → composer → shell → rendered
surface. This is the "discover the boundary by building it, then write it
down" deliverable the ADR requires. Owned paths: `src/composer/`,
`src/shell/`, `app/page.tsx`, `app/layout.tsx`, `app/api/compose/`.

**Updated after review**, once the merge to `main` widened this package's
scope to include `src/ui/` for one task: two follow-ups landed —

1. **Rung one now composes.** `ComposeOutcome` gained a `"prose"` variant
   (`{ text, sources }`); the composer offers a second tool
   (`proseSchema.ts`'s `emit_prose_answer`) whenever `rung.choice ===
   "text"`, and the shell renders the answer in the transcript rail, never
   the canvas (`Shell.tsx`'s `ProseAnswer`). "What surprised us" and "What I
   could not do" below are corrected accordingly — the composer/shell
   split described in this document was written *before* this closed the
   sharpest gap it named.
2. **The catalog mirror is deleted.** `src/composer/monitorCatalogMeta.ts`
   is gone. `src/ui/**` was brought into this package's scope specifically
   to fix the Turbopack constraint at its actual source rather than around
   it — see "A contract that fought us" below, rewritten to describe what
   actually shipped instead of the workaround.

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

The workaround that shipped initially: `src/composer/monitorCatalogMeta.ts`,
a hand-mirrored `ComponentCatalog` for the six MONITOR-eligible specs
(`type`, `description`, `modes`, `propsSchema` — `render` stubbed, since
it's never called server-side), cross-checked field-for-field against the
real catalog in `monitorCatalogMeta.test.ts` (safe under Vitest/Node, which
has no Turbopack RSC boundary). It was exactly the "two hand-written
mirrors that can drift" shape Wave 0's own convention warns against; the
difference was that drift would have been a test failure, not a silent
divergence.

**A second, smaller gap found the same way:** `catalog.forMode("MONITOR")`
on the *real* catalog includes `SecretField`, `ConnectionRow`,
`FolderPicker` and `ModelPicker` — the settings-form primitives — because
those four declare `modes: [ALL SIX]` (correct in the sense that a settings
field has no natural "mode," wrong in the sense that it would let a
MONITOR composer's Tier 1 retrieval genuinely select `SecretField` for the
user's canvas).

**Update — the mirror is gone; see "The metadata/render split" below.**
Once ownership of `src/ui/**` was handed to this slice, the actual
structural fix (splitting schema/description from render) replaced the
mirror entirely. The settings-primitive exclusion above is still real and
still handled — now as a small, explicit filter in
`app/api/compose/route.ts` (`NOT_COMPOSABLE`), not a mirror that omits
those four entries.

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

- **No OpenAI composer implementation.** `ai`/`@ai-sdk/openai` are not
  installed (task scope: install nothing). `createComposerProvider("openai",
  ...)` returns a `ComposerProvider` whose `compose()` throws a typed
  `ComposerProviderError` naming this and pointing at
  `anthropicComposer.ts` as the shape to mirror. The Anthropic path is real
  (`fetch`-based, no SDK) and fully implements every allowlist constraint in
  the spec.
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
- **No word-by-word streaming for prose answers** — see the composer's
  README, "What I didn't build", for why that's a real scope cut (`strict:
  true` tool-only output has nowhere for a bare streamed string to live).

Both `/settings` (Agent I, merged from main after this report was first
written) and free-text rung-one answers (this session's follow-up, below)
are resolved and no longer belong on this list.

---

## Follow-up: rung one, and deleting the catalog mirror

Two things came back after the slice was reviewed and merged: the sharpest
gap the review itself named (rung one resolved correctly and then did
nothing), and a restriction that was lifted (ownership of `src/ui/**`, so
the catalog mirror's root cause could actually be fixed instead of worked
around).

### Rung one is real now

`ComposeOutcome` gained a third variant, `{ kind: "prose"; text: string;
sources: SourceRef[] }` (`src/contracts/provider.ts`). The composer
(`anthropicComposer.ts`) now branches on `input.intent.rung.choice ===
"text"` and, in that case, offers **only** `proseSchema.ts`'s
`emit_prose_answer` tool — never `emit_surface_patches`. That's a
structural guarantee, not a prompt suggestion: the patch tool is never in
the request body for a rung-one turn, so it cannot come back with patches
by construction. Citations resolve against the closed allowlist of records
actually given (invariant 4) — `toProseOutcome` drops any `SourceRef` whose
`packId`+`recordId` doesn't match a real record, per-citation, never
failing the whole answer over one fabricated source.

`Shell.tsx`'s `runCompose` now calls the composer for every resolved turn,
including rung one, and its handling of the final outcome is a `switch` on
`outcome.kind` with a `never`-typed `default` branch — the exact fix the
review asked for. That default throws if `ComposeOutcome` ever grows a
fourth variant nobody's updated this switch for; before, that same event
(the `"prose"` variant landing with no shell-side handling) produced no
type error at all, which is precisely how it went unhandled the first
time. Verified concretely with a mounted `<Shell>` test
(`Shell.prose.test.tsx`) that resolves a real rung-one turn against mocked
`/api/resolve`/`/api/compose` responses and asserts the answer renders in
the transcript rail while the canvas (the cold-start heading) stays
untouched.

**What's still not there:** a text-rung turn that returns `patches` anyway
(a mismatch between what the gate expected and what the composer decided)
is surfaced as `"ignoredMismatch"` in the rail rather than silently
dropped, but it's still not applied — there's no attempt to reconcile "the
gate said rung one, the model thought otherwise." That asymmetry is
visible now, at least, rather than invisible.

### The catalog mirror is deleted, not shrunk

**What the split cost:** every one of the fifteen `ComponentSpec`s in
`src/ui/**` (eleven primitives, four settings fields) had to be touched —
each split into an `X.meta.ts` (no `"use client"`: the props schema(s), the
description, `modes`, and `manipulations`, ending in `export const xMeta:
ComponentMeta`) and a rewritten `X.tsx` (still `"use client"`: the React
component, unchanged, plus `export const xSpec: ComponentSpec = { ...xMeta,
render }`). `src/ui/componentMeta.ts` defines the one new type
(`ComponentMeta = Omit<ComponentSpec, "render">`); `src/ui/catalogMeta.ts`
aggregates the fifteen `.meta.ts` exports into a server-safe catalog,
structurally parallel to (but a separate class from) `catalog.ts`'s real
one. In wall-clock terms this was the single largest piece of work in this
follow-up — fifteen files is fifteen files — but it was almost perfectly
parallelizable (each primitive is independent of every other), so it ran
as four concurrent forks against one hand-verified reference split
(`Prose.tsx`/`Prose.meta.ts`) and landed clean on the first pass: `npx tsc
--noEmit` and every touched primitive's own test file were green after each
fork's work, with zero behavior changes anywhere (`src/ui/catalog.test.ts`
— no duplicate types, same list length, `get()` still resolves by
reference — passed unmodified throughout). The genuine ongoing cost is not
the migration itself but the standing discipline it adds: a sixteenth
primitive, or a new mode, now has to remember to write the split rather
than one file. `src/ui/catalogMeta.test.ts` no longer checks for *drift*
(there's only one source, so drift is structurally impossible — both
`catalog.ts` and `catalogMeta.ts` import the literal same `xMeta` object
per primitive, verified by `toBe` reference equality in that test, not deep
equality) — what it actually guards is that the split itself stays
complete: fifteen entries, no duplicates, same per-mode counts as the real
catalog.

**Whether the Turbopack failure disappears or just moves: it disappears,
verifiably, not just relocates.** The failure was never really "the
catalog" — it was "a Route Handler importing a module whose import graph
reaches a `"use client"` file." `src/ui/catalogMeta.ts`'s entire import
graph (`componentMeta.ts` plus fifteen `X.meta.ts` files) now contains zero
`"use client"` directives, transitively, by construction — there is no
file left in that graph capable of triggering the bug. This was verified,
not assumed: `app/api/compose/route.ts` imports `catalogMeta` at the
**top** of the file now (a plain static import, no `await import()`
workaround needed), and both `npm run build` and a booted `next dev` /
`next start` round-trip a real `POST /api/compose` request (rung `"text"`,
nothing configured) to a clean typed `{ok:false, reason:"not_configured"}`
response — no 500, no "Duplicate ComponentSpec.type" error, in either mode.
The dynamic-`import()` workaround in the route is gone along with the
mirror. If a sixteenth primitive is added to `src/ui/**` without a
`.meta.ts` twin and something server-side reaches for its schema via
`catalog.ts` instead of `catalogMeta.ts`, the failure would reappear for
*that one type* — but that is now a matter of following the established
pattern, not a standing constraint anyone has to route around.

One deliberate, narrower policy decision survived the split: `SecretField`,
`ConnectionRow`, `FolderPicker` and `ModelPicker` still declare `modes:
[ALL SIX]` in their real specs (unchanged — fixing that field itself was
judged out of scope for this follow-up, a `src/ui` semantic question
distinct from the client/server split). `app/api/compose/route.ts` excludes
those four by name (`NOT_COMPOSABLE`) from both the prompt's catalog and
the validator's `get()`, so a hallucinated `addComponent` naming
`"SecretField"` fails exactly as it would if the type didn't exist. That
exclusion is a composer POLICY layered on top of a catalog that stays
faithful to what `src/ui` actually declares — not a second place the
catalog's real contents are edited.

## What actually got verified, not just written

`npm run typecheck`, `npm run build`, and `npx vitest run` all pass (599
tests, 2 pre-existing skips unrelated to this package). The app was booted
for real, twice — once under `next dev`, once under `next start` against
the production build — and both:

- render the ambient onboarding surface (never blank) with nothing
  configured, pointing at `/settings` (which now exists and serves — Agent
  I merged from main);
- render a distinct, legible degraded surface when Linear is configured
  with a bad key but Anthropic/Typesafe are not (`linear_unreachable`, not
  the same screen as `no_connections`);
- return a typed `{ok:false, reason:"not_configured"}` frame from
  `/api/compose` — for BOTH a card-rung and a text-rung request, post the
  metadata split — and a typed `IntentFailure{reason:"not_configured"}` from
  `/api/resolve` — both 200s, both legible, neither a stack trace;
- serve `/spec` with all fifteen primitives present and both themes
  (`data-theme="light"`/`"dark"`) rendered, confirming the metadata split
  changed nothing observable about the catalog it reads;
- serve `/api/connections` with no secret in any of the five connections'
  payloads.

`npm run build`'s route table shows `/settings` and `/spec` both `○`
(static) — the regression test Agent I's own note in
`Docs/01-architecture.md` names for the client/server boundary staying
intact through this follow-up.

Two component-level integration tests exercise the real code end to end,
not fixtures standing in for it:
`src/shell/SurfaceRenderer.integration.test.tsx` renders the real cold
start through the real Tier 1 catalog and the real surface engine's
`commit`, then fires an actual DOM click through the real
`dispatchManipulation` path and asserts the resulting `updateData` write.
`src/shell/Shell.prose.test.tsx` mounts the full `<Shell>`, resolves a
mocked rung-one turn, and asserts the composed prose answer renders in the
rail while the canvas stays exactly at its cold-start state.
