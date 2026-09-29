# `src/surface` — the surface engine

Agent A. Pure TypeScript data structure library: no React, no network, no
imports from `src/ui/`. This is the one package in the repo that has zero AI
in the loop — see `Docs/decisions/0003-patches-not-regeneration.md`.

`SurfaceState` is a **flat component list plus a separate data layer** (both
defined in `src/contracts/surface.ts`, frozen). The only way that state
changes — from the composer, a user manipulation, or an upstream data push —
is a `SurfacePatch` applied through this package.

## API

```ts
applyPatch(state, patch, validator) -> { ok: true, state, inverse: SurfacePatch[] } | { ok: false, error }
applyBatch(state, patches, validator) -> { ok: true, state, inverse: SurfacePatch[] } | { ok: false, error }
```

Both are pure: the input `state` is never mutated, and on failure the caller
gets back only an error — never a partial state. `applyBatch` is therefore
atomic by construction: if patch *n* fails, patches `1..n-1` were applied to
an intermediate value that is simply discarded, and the original `state`
reference the caller holds is untouched.

**`inverse` is an array, not a single patch.** Applying its elements *in
order* undoes the original patch. It is non-empty and almost always length
1 — every op except `updateData` always returns exactly one. `updateData`
returns two only when a single write both auto-vivifies/overwrites-through-a-
scalar AND carries `sources`; see "Provenance" below for why one
`{path, value, sources}` tuple can't express that case. `applyBatch`
concatenates every input patch's own inverse steps, in order; to undo the
whole batch, apply `[...inverse].reverse()` — a patch's own multi-step
inverse is safe to have reversed relative to itself too (see "Provenance").

`validator: PatchValidator` (from `src/contracts/component.ts`) is injected
by the caller. It gates the two ops that write component props
(`addComponent`, `updateProps`) so this package never has to import the real
component catalog from `src/ui/`.

`undo` / `redo` and `revision` bookkeeping live in `history.ts`:

```ts
createHistory(state) -> SurfaceHistory
commit(history, patches, validator) -> { ok: true, history } | { ok: false, error }
undo(history, validator) -> SurfaceHistory
redo(history, validator) -> SurfaceHistory
```

`serialize` / `deserialize` (`serialize.ts`) round-trip a `SurfaceState`
losslessly through JSON, validating on the way back in with
`surfaceStateSchema`.

`unsourcedDataPaths` / `orphanedProvenancePaths` (`provenance.ts`) query the
gap between `data` and `provenance` — see "Provenance" below.

## Patch semantics

### `addComponent { id, component, parent?, index? }`
Adds `component` under key `id`. **`id` must equal `component.id`** — the
schema allows a patch where they differ, and rather than silently coercing
one to the other (which the contract explicitly rules out for referenced
ids, and which would be worse here since it'd rewrite the payload the caller
built) this rejects the patch. `id` must not already exist.

`parent`, if given, must reference an existing component; `id` is spliced
into its `children` at `index` (clamped to the current length; omitted
means "append"). **`parent` is optional** — a component can be added
unlinked from the tree. That is exactly the tier-3 "sandboxed, awaiting
promotion" shape from `contracts/component.ts`: synthesize it via
`addComponent` with no `parent`, and once a human approves it, splice it in.

Inverse: `removeComponent`.

### `removeComponent { id }`
Removes `id` from `components` and, if some component's `children` array
referenced it, splices it out there too. `id` must exist and must not be
`state.root`.

This does **not** cascade to `id`'s own `children` — a flat, ID-referenced
graph has no notion of "subtree" the reducer is obliged to chase, and
cascading would make the inverse (and the property tests) combinatorially
worse for no real benefit. Any now-unreachable descendants stay in
`components`, simply unreferenced from `root` — inert, not corrupt. If a
caller wants them gone too, it removes them explicitly.

Inverse: `addComponent` with the exact removed component, restored at its
original parent and index.

### `updateProps { id, props }`
Shallow-merges `props` into the existing component's props, then validates
the **merged** result via `validator.validateProps(type, merged)`. `id` must
exist.

**Convention: a value of `undefined` in `props` deletes that key** rather
than setting it to `undefined` (JSON has no `undefined`, so this is
unambiguous and it round-trips through `JSON.stringify` for free — an
`undefined` prop simply vanishes). This is what lets `updateProps`'s inverse
express "this prop didn't exist before": it sets it back to `undefined`.

Inverse: `updateProps` with the pre-merge value of exactly the touched keys
(`undefined` for keys that were previously absent).

### `moveComponent { id, parent, index }`
Reparents `id` under `parent` at `index` (removed from its old parent's
`children`, spliced into the new one; clamped). `id` must exist, must not be
`state.root`, `parent` must exist, `parent !== id`, and `parent` must not be
a descendant of `id` (cycle rejection).

**`id` must already have a parent.** The schema's `moveComponent.parent` is
required, so there is no way to express "move to unlinked" as an inverse —
if this op allowed moving an unlinked (tier-3 provisional) component into
the tree, undoing that move could never be expressed as a `moveComponent`
back to "no parent". Rather than silently produce a non-invertible patch,
`moveComponent` on an unlinked component is rejected with a message pointing
at the alternative: **promotion is `removeComponent` + `addComponent` with
the new `parent`** (both ops that already lose or gain a parent link and
whose inverses handle that symmetrically). This is a real, if narrow, gap
between what `component.ts`'s tier-3 promotion story implies and what
`moveComponent`'s schema can invert — flagged in the handback report rather
than worked around by widening the contract.

Inverse: `moveComponent` back to the original parent and index.

### `updateData { path, value, sources? }`
The cheap path. Writes `value` at `path` inside `data` only —
**`components` is passed through by reference, never copied or touched.**
`path` is JSON-pointer-ish per the contract (leading `/`, `~1`/`~0`
escaping for literal `/`/`~`); a segment that parses as a non-negative
integer indexes into an array at that depth, otherwise it's an object key.
Missing intermediate containers are created as objects when writing.

Same `undefined`-deletes convention as `updateProps`: `value: undefined`
removes the key. `updateData`'s inverse uses this to represent "this path
did not exist before the write" without a dedicated tombstone op.

**Array elements are the one place "delete" can't just remove the slot.**
`updateData` only has a "set the value at this path" primitive — there is no
insert. Splicing on delete (shifting later elements down) would make that
delete un-invertible, since undoing it would require an insert-and-shift
that `updateData` has no way to express. So deleting a *non-trailing* array
index writes `null` in its place instead of removing it; only deleting the
*trailing* index actually shrinks the array. Either way, undoing it is a
plain "write the old value back at that index" — no shifting, ever. A
caller that wants a real shift-and-shrink removal reads the array, splices
it locally, and replaces the whole array in one `updateData` write instead —
trivially invertible, since restoring it is just "write the old array back."

Malformed paths (no leading `/`, bare `/`, a non-numeric segment where an
array is being indexed with a defined value) are rejected, not coerced.

**The inverse targets the path where `data` actually first diverges from
the write, which is not always the write's own path.** A single
`updateData` write can auto-vivify several missing levels (`data` had no
`/cohorts`; `updateData("/cohorts/churned/count", 1)` creates all three), or
write straight through an existing scalar (`data.notes` was `null`;
`updateData("/notes/0", "x")` replaces that `null` with `{"0":"x"}`). In
both cases, deleting just the leaf on undo would leave the wrong thing
behind — an empty `{}` where `/cohorts` never existed, or an object where
`notes` used to be a bare `null`. So before applying a write, the reducer
walks `path` against the *current* `data` (`findRestorePoint` in
`data-path.ts`) to find the shallowest point that write actually changes —
a missing key, or an existing non-container value about to be written
through — and the inverse acts there instead: delete that whole prefix if
nothing was there, or restore that prefix's exact prior value if something
was. Reached cleanly through existing containers, this degenerates to the
obvious case: the inverse targets the write's own path.

This has to be computed from `data` as it was *before* the write — an
emptied container looks identical afterward whether it was freshly created
by this write or was already legitimately, intentionally empty. That
ambiguity is exactly why there is no cascade-pruning in `deleteIn` itself:
pruning would guess, and sometimes guess wrong.

### `setMode { mode }`
Sets `state.mode`. Inverse: `setMode` with the previous mode.

## Provenance

`sources` is the only way `provenance` changes. It travels on `updateData`,
atomically with the value it describes, keyed by `path` **exactly as
given** — never by whatever shorter `findRestorePoint` prefix the value
side might use (see below):

- **absent** (the field left out, or explicitly `undefined`) — leave
  `provenance[path]` untouched.
- **`SourceRef[]`** (possibly empty) — set `provenance[path]` to exactly
  that array.
- **`null`** — clear `provenance[path]`.

There is deliberately no standalone `setProvenance` op — see
`contracts/surface.ts`: a provenance write that can drift from the value it
describes is worse than none. `null` rather than `undefined` for "clear" is
what makes the inverse of "wrote a sourced value where none existed"
expressible at all: `undefined` already means "leave alone," so it can't
also mean "there was nothing here before, put it back to nothing."

Inverse: whatever `provenance[path]` was a moment before this write —
`null` if it didn't have an entry, the exact prior array if it did.

**Why this sometimes needs a second inverse step.** `findRestorePoint`
(used for the *value* side, see above) can resolve to a prefix shorter than
`path` itself, when the write auto-vivifies or writes through a scalar. In
that case `path` itself provably did not exist a moment ago — but
`provenance` is a flat dictionary, structurally unrelated to `data`'s
nesting, and is keyed by the *exact* `path`, not by whatever ancestor
prefix the value happened to need. A single `{path, value, sources}` tuple
cannot name two different paths, so when a write both shortens (for the
value) AND touches `sources`, the inverse is two steps instead of one:

1. **At `path` itself** (the full, original path): `value: undefined`
   (guaranteed a no-op-safe delete — see above) and `sources` restoring or
   clearing provenance at that exact key.
2. **At the shorter `findRestorePoint` path**: the ordinary value restore,
   with `sources` left untouched (nothing more to do there).

The relative order between these two doesn't matter: step 2's write/delete
is a *full replace* at the shallower ancestor, so it produces the correct
final value regardless of whether step 1 ran before it (in which case step
2 simply overwrites/removes whatever step 1 left behind) or after it (in
which case step 1's own value-write becomes a no-op, since step 2 already
removed everything under that ancestor — but its `sources` clear/restore
still applies unconditionally, independent of `data`'s state). This is also
why `applyBatch`'s "reverse the whole flattened inverse list to undo a
batch" stays correct even though some patches contribute two steps instead
of one — see the property test `"the two-step inverse round-trips even
applied in the opposite relative order"` in `reducer.test.ts`.

When the write's own path is reached cleanly through existing containers
(the common case), this collapses to one step, identical to before this
field existed.

`unsourcedDataPaths` / `orphanedProvenancePaths` (`provenance.ts`) query the
gap between `data` and `provenance` that can still arise (a value written
with no `sources`, or a `sources`-less delete leaving a stale entry behind):

- `unsourcedDataPaths(state)` — every leaf path in `data` with no (or an
  empty) `provenance` entry.
- `orphanedProvenancePaths(state)` — the complement: `provenance` entries
  that no longer point at anything live in `data`. Nothing prunes these
  automatically.

## `revision`

The reducer (`applyPatch` / `applyBatch`) never touches `SurfaceState.revision`.
It can't: an inverse is just another `SurfacePatch`, indistinguishable in
shape from a "forward" one, so if applying a patch always bumped `revision`
by one, applying a patch and then its inverse would leave `revision` two
higher than where it started — which would break the core round-trip
guarantee this package is built to prove.

Instead `revision` is owned by `history.ts`: `commit` bumps it by exactly
one per committed batch (a "turn"), regardless of how many patches were in
it; `undo` steps it back down; `redo` steps it back up. If you're applying
patches directly through `applyPatch`/`applyBatch` without going through
`history`, `revision` is yours to manage.

## Testing

- `reducer.test.ts` — one block per op, including every rejection path
  (unknown id, duplicate id, id/component.id mismatch, root removal/move,
  cycle, malformed path, batch atomicity, validator rejection).
- `reducer.property.test.ts` — the core guarantees, generated (see
  `testing/`, a hand-rolled seeded generator — there is no property-testing
  library in `package.json` and this package adds no dependencies). Every
  generated `updateData` patch carries a `sources` roll (absent / `null` /
  an array), so the invertibility property below exercises the one- and
  two-step inverse paths, and every provenance state (untouched / set /
  cleared), without a single hand-picked case:
  1. **Invertibility**: for ≥1000 random patch sequences, applying the
     sequence and then its inverses in reverse order returns byte-identical
     (deep-equal) original state — `provenance` included.
  2. **`updateData` never restructures**: for ≥1000 random `updateData`-only
     sequences, `state.components` keeps the same object identity
     throughout, not just deep-equality.
  3. **Batch atomicity**: for ≥1000 random batches with one deliberately
     invalid patch spliced in, `applyBatch` fails and the original state
     object is unchanged (deep-equal to a pre-call snapshot).
- `serialize.property.test.ts` — ≥1000 random states round-trip through
  `serialize`/`deserialize` byte-for-byte (deep-equal).
- `history.test.ts` — commit/undo/redo, revision bookkeeping, redo-stack
  clearing on new commits.
- `provenance.test.ts`, `data-path.test.ts`, `tree.test.ts` — unit coverage
  for the supporting modules.
