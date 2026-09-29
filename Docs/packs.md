# Capability Packs — what's here, and how to add a third

**Scope of this doc:** the two packs Agent B built (`src/packs/linear/`,
`src/packs/docs/`) and the API surface over them (`app/api/packs/`). For the
contract itself, read `src/contracts/pack.ts` and `src/contracts/README.md`
first — this doc assumes you've read those.

## What a pack is, concretely

A `CapabilityPack` is `{ id, adapters, catalog, modes, actions, core? }`. This
package only owns the `adapters` and the deterministic `core` half of that —
`catalog` (Tier 1–3 components, agent C) and `actions` (agent K) are built
elsewhere and assembled into a full `CapabilityPack` at integration time, not
here. What ships from this package is:

```
src/packs/linear/
├── schema.ts            Zod DTOs for data crossing the Linear API boundary
├── gateway.ts            Real @linear/sdk-backed gateway, normalized to schema.ts
├── mapping.ts             LinearIssue/Comment/Project/Cycle -> DataRecord
├── adapter.ts              DataAdapter: fetch(query) / get(id)
├── attentionService.ts      Impure wiring: gateway -> core/attention.ts
├── core/
│   ├── attention.ts          DETERMINISTIC. No imports beyond plain types.
│   └── changeDetection.ts    DETERMINISTIC diff -> ExternalChange
├── testSupport/
│   ├── fixtureGateway.ts      LinearGateway backed by committed JSON fixtures
│   └── fixtureCredentialStore.ts  In-memory CredentialStore for tests/local dev
└── fixtures/*.json        Committed "recorded" responses (see caveat below)

src/packs/docs/
├── types.ts               DocsSettings, ParsedDocument
├── allowlist.ts             THE security boundary — read this before anything else
├── frontmatter.ts            gray-matter parsing: title, headings, wikilinks
├── corpus.ts                  Walks only already-allowlisted folders
├── bm25.ts                     Lexical retrieval (Okapi BM25, field-weighted)
├── mapping.ts                   ParsedDocument -> DataRecord
├── adapter.ts                    DataAdapter
├── listFolders.ts                  For the settings UI's FolderPicker
├── core/changeDetection.ts          Same shape as linear's, duplicated on purpose
└── fixtures/vault/**                A tiny fixture vault, incl. a sensitive file
                                      and a symlink that escapes the vault root

app/api/packs/
├── _lib/store.ts                     Module-singleton adapters + change trackers
├── [pack]/route.ts                     GET query -> DataRecord[]
├── [pack]/changes/route.ts               GET -> ExternalChange (poll-based)
├── linear/attention/route.ts               GET -> AttentionItem[]
└── docs/folders/route.ts                     GET -> string[] (folder picker)
```

## Adding a third pack

1. **Create `src/packs/<name>/`.** Give it a `schema.ts` (Zod, for anything
   crossing an external boundary), a `mapping.ts` (→ `DataRecord`), and an
   `adapter.ts` that returns an object satisfying `DataAdapter` (`id`,
   `kinds`, `fetch(query)`, `get(id)`).
2. **Credentials and settings come from `CredentialStore`, never
   `process.env`.** Add your connection id to `src/contracts/credentials.ts`'s
   `connectionIdSchema` (that file is frozen post-Wave-0 — raise the change,
   don't just make it) and read `credentialStore.readSecret(id)` /
   `credentialStore.status(id).settings` inside your adapter, exactly like
   `linear/adapter.ts` and `docs/adapter.ts` do.
3. **If your pack talks to a real API, put a gateway seam between it and
   everything else** (`linear/gateway.ts` is the template): normalize the
   external SDK's lazily-resolving, awkward-to-mock shapes into your own
   plain DTOs once, at the boundary. Everything downstream — mapping,
   attention, tests — works against the DTOs and never touches the SDK.
4. **Ship a `testSupport/` fixture implementation of whatever your gateway
   interface is**, plus committed fixture data, so your adapter is testable
   without a live connection. Never hit a live API in a test that runs in CI.
5. **If your pack contributes to attention-style ranking, keep the rules in
   a `core/` module that imports nothing but plain types** — no React, no
   SDK, no storage client (invariant 1). No model may touch it (invariant 3).
   Wire the impure fetch-then-rank glue in a separate file (see
   `attentionService.ts`) so the core stays a pure function of its inputs.
6. **Change detection**: reuse the `ChangeTracker` pattern
   (`core/changeDetection.ts` in either pack) — it's deliberately duplicated
   rather than factored into a shared module outside this package's owned
   paths (see "Why change detection is duplicated, not shared" below).
7. **Wire it into `app/api/packs/_lib/store.ts`** alongside the existing two
   adapters, and add a `[pack]/route.ts`-style handler if it needs
   pack-specific endpoints (like `linear/attention` or `docs/folders`).
8. **Register it as a `CapabilityPack`** — combining your `adapters` and
   `core` with a `catalog` (agent C) and `actions` (agent K) — at whatever
   integration point the shell (agent G) ends up owning the pack registry.
   That registry does not exist yet in this tree; this package deliberately
   stops at exporting the adapter/core pieces rather than fabricating a fake
   `catalog`/`actions` to satisfy the full interface.

## The allowlist boundary (docs pack)

This is the one piece of this package that matters more than the code around
it, so it gets its own section.

**The rule:** `resolveAllowedFolders` (`docs/allowlist.ts`) returns zero
folders unless `settings` is present, `settings.root` is a non-empty string,
AND `settings.allowlist` is a non-empty array. No default root. No default
allowlist. No "if the allowlist is empty, index the whole root" convenience
fallback — that convenience is exactly the failure mode this exists to
prevent, because the real corpus is a personal vault containing a credentials
file.

**Two independent checks per entry**, both mandatory:

- *Lexical*: reject an absolute path outright; reject any entry containing a
  `..` path segment, however deep (`Notes/../../outside` is caught the same
  as `../outside`).
- *Physical*: resolve the entry with `fs.realpath` (which follows symlinks)
  and confirm the result is still inside the root's own `fs.realpath`. A
  folder name can look completely safe and still be a symlink pointing
  anywhere on disk — the lexical check alone cannot catch that. The fixture
  vault (`docs/fixtures/vault/Escape`) is a real symlink on disk pointing
  outside the vault, committed specifically so this is tested against an
  actual filesystem escape, not just a string.

**The same physical check runs again during the walk**, not just at
allowlist-resolution time (`corpus.ts`'s `walk()`), because a symlink can
live *inside* an already-validated folder and point outside root. One bad
symlink discovered mid-walk is skipped, not fatal to the rest of the walk.

**`listFolders` (the settings UI's folder picker) applies the same
symlink-escape guard**, even though it runs before an allowlist exists —
otherwise the picker itself would leak the existence of paths outside root.

## Why `fetch()` return-empty semantics differ between the two packs

The spec's hard constraint is "failures surface; never return `[]` to paper
over an API error." The docs pack's `fetch()` *does* return `[]` for an
unconfigured/empty allowlist — that is not a violation, it's the spec's own
explicit safe-default requirement for this specific case, and it's a
different case from an actual error. The Linear adapter, by contrast,
**throws** when its connection is unconfigured, because there is no
equivalent "correct empty state" for Linear — an unconfigured Linear
connection is unambiguously a misconfiguration, not a deliberate security
posture. Genuine read errors inside an *already-validated* docs folder (a
permissions error on one subfolder, say) are swallowed at the single-file
level in `corpus.ts`'s `walk()` so that one bad entry doesn't blank out an
otherwise-good corpus — this is a resilience choice, not a security one, and
is orthogonal to the allowlist boundary itself.

## Why change detection is duplicated, not shared

`src/packs/linear/core/changeDetection.ts` and
`src/packs/docs/core/changeDetection.ts` are ~50 lines of identical logic.
They are not factored into a `src/packs/shared/` module because this
package's owned paths are exactly `src/packs/linear/**`, `src/packs/docs/**`
and `app/api/packs/**` — nothing else. A shared module outside those three
paths would be scope creep past what was assigned. If a third pack needs the
same logic, that's the moment to raise factoring it out, not before.

## The canonical data-path convention for `ExternalChange.patches`

`ExternalChange.patches` is typed as `SurfacePatch[]`, which normally
addresses a specific `SurfaceState`'s component graph — something a data
adapter has no visibility into (it doesn't know which surface, if any, is
currently showing one of its records). The convention adopted here: every
changed record is published as an `updateData` patch (the cheap op that
never touches the component graph) at a canonical path,
`/packs/<packId>/records/<recordId>`. Any component bound to that path picks
up the change. **Composing which components bind to which record is
integration work for the surface engine / composer** (agents A/F), not this
package — this doc just states the convention so that wiring is a lookup,
not a guess.

A removed record is never silently dropped: its last-known `DataRecord` is
kept and a `fields.deletedAt` timestamp is merged in, so a bound component
can flag it rather than have it vanish out from under the user (ADR 0006,
"nothing in use disappears").

## Fixture honesty

**No live Linear workspace or credentials exist yet.** The Linear fixtures
(`linear/fixtures/*.json`) are hand-built to match the exact shapes
`linear/gateway.ts` normalizes real `@linear/sdk` responses into — validated
against the same `schema.ts` Zod schemas the real gateway's output must
satisfy — but they are not literal recordings of live traffic. They are
committed, deterministic, and exercised for real (the fixture gateway
implements the identical `LinearGateway` interface production code does), so
this is not a faked integration in the sense the spec warns against — but it
is worth being honest that "record once" hasn't happened yet, because there
was nothing to record against. Swapping in real recordings later is a
fixture-file change, not a code change. See the handback report for the one
place this genuinely matters: comment @-mention extraction (below).

## Known gap: comment @-mention extraction is unverified

`gateway.ts`'s `extractMentionedUserIds` regex-matches Linear's markdown
mention-link convention against a comment's rendered `body`
(`[@Name](mention://user/<id>)`). The canonical mention data lives in the
comment's ProseMirror `bodyData`, but the installed `@linear/sdk` (97.x)
does not surface `bodyData` on its `Comment` model — only the derived `body`
markdown string — and there is no live workspace to inspect a real payload
against. If the actual rendered format differs, the regex simply never
matches: the `mentioned` attention rule fails closed (mentions are missed,
not fabricated), which is the safe direction for something ranking a
person's morning, but it should be verified against a real comment body
before anyone trusts that rule in production.
