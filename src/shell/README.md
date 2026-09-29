# `src/shell` — the app shell and ambient cold start (Agent G, MONITOR only)

Built as part of the ADR 0008 vertical slice. See
[`Docs/composer-shell.md`](../../Docs/composer-shell.md) for the full report
on what this looked like once built, what surprised us, and what's still
missing.

## Pieces

**Pure, no React, no network — the actual logic, fully unit-testable:**

- `monitorColdStart.ts` — builds the deterministic MONITOR cold start
  (`SurfaceState`) from B's `AttentionItem[]`. No model call, ever
  (invariant 3).
- `attentionView.ts` / `statusRollup.ts` — `AttentionItem[]` → `RecordList`
  / `MetricTile` props. The "what needs you" / "where things stand" zones.
- `liveSync.ts` — diffs a fresh attention poll against the last-known one
  into a `SurfacePatch[]` batch (ADR 0006).
- `interactionFreeze.ts` — the patch queue: applies immediately while idle,
  holds while `InteractionState` is non-idle, drains in order on release.
  Treat a regression here as a P0 — it's the single requirement that makes
  live data survivable.
- `manipulate.ts` — `dispatchManipulation`: tries `ManipulationSpec.fastPath`
  first; only builds an `InputEvent` (with `description` always populated)
  when it returns `null`. "The single most important wiring in the
  package."
- `confidenceGate.ts` — maps a `ResolveOutcome` to take/offer/text plus an
  optional strong runner-up.

**React, client-side:**

- `SurfaceRenderer.tsx` — walks the flat, ID-referenced component graph and
  renders it, grouping a node's children by `slot`. Nobody else in the repo
  owns this walk — see `Docs/composer-shell.md`, "Who walks the tree".
- `Shell.tsx` — wires all of the above together: interaction freeze, the
  attention poll, `/api/resolve` + `/api/compose` calls, the transcript
  rail, the escape-hatch text input.
- `Onboarding.tsx` / `DegradedState.tsx` — the two "never blank" surfaces:
  first-run (nothing configured) and a failed turn (including
  `not_configured`, what you'll actually see today).
- `AttentionActionRow.tsx` — the K forward dependency: real, visibly
  disabled action buttons, not silently dead ones. See its own doc comment.

## Entry point

`app/page.tsx` is an async Server Component (NOT the `ai/rsc` mechanism ADR
0001 rules out — ordinary Next.js data fetching) that checks
`credentialStore.status("linear")`, computes the attention queue
(`getCachedAttention`, a short-TTL memo — see "precompute and cache" below),
builds the cold start, and hands both to `<Shell>`. `force-dynamic` because
none of this may be baked in at build time.

## What I could not do / left for later

- **`/settings` does not exist in this worktree.** Agent I builds it in
  parallel with this slice (ADR 0008's stage 2a), not before it. Every
  "point at Settings" link in `Onboarding.tsx`/`DegradedState.tsx` is
  correct and will resolve once I lands; verified as a 404 today, which is
  expected, not a bug in this package.
- **Pin and export are visible-but-not-wired,** same treatment as the K
  action port, and for the same reason: neither appears in this task's "what
  must be true when you are done" list, and building `.dino/surfaces/`
  persistence would need a new `app/api/surfaces/**` route outside this
  package's owned path (`app/layout.tsx`, `app/page.tsx`,
  `app/api/compose/`). Flagged rather than half-built.
- **No free-text rung-one answer.** See the composer's own README, "What I
  didn't build" — the same gap from the other side.
- **Precompute/cache is real but simple.** `attentionCache.ts` is a 10s TTL
  memo, not invalidation-on-change. `Shell.tsx`'s own live poll
  (`ATTENTION_POLL_MS`) is what actually keeps an OPEN page current; the
  cache only bounds how often a fresh page load recomputes.
