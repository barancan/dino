# Connections — adding a provider

Read [ADR 0005](decisions/0005-runtime-connections.md) first if you haven't. Short
version: connections are configured at runtime through `/api/connections`, not through
`.env`. Env vars are optional bootstrap only, read once, ever.

## What lives where

```
src/connections/
├── paths.ts               # $DINO_STORE_PATH resolution, .dino/ creation (owned by this package)
├── redact.ts               # strips secrets/key-shaped strings from anything derived from a provider call
├── util.ts                 # errorMessage(), truncate()
├── store.ts                 # FileCredentialStore — the CredentialStore implementation
├── index.ts                  # barrel export; import from "@/connections"
└── providers/
    ├── registry.ts           # ConnectionId -> ProviderSpec map
    ├── anthropic.ts
    ├── openai.ts
    ├── typesafe.ts
    ├── linear.ts
    └── docs.ts                # the one connection with no secret

app/api/connections/
├── route.ts                       # GET  -> ConnectionStatus[]
├── [id]/route.ts                  # GET  -> ConnectionStatus
├── [id]/secret/route.ts           # PUT { secret } -> ConnectionStatus · DELETE -> ConnectionStatus
├── [id]/settings/route.ts         # PUT { settings } -> ConnectionStatus
├── [id]/test/route.ts             # POST -> { ok, detail }
└── _lib.ts                        # shared param parsing (not a route: leading `_`)
```

The persisted file is `$DINO_STORE_PATH/connections.json` (default `./.dino/connections.json`),
created `0600`, gitignored. This package owns creating `.dino/`; nothing else should.

## Adding a provider

1. Add the id to `connectionIdSchema` in `src/contracts/credentials.ts` — **this is a
   frozen contract**; changing it means every consumer needs to know. Don't do this
   lightly, and say so if you do.
2. If the provider takes a model, add its allowlist to `src/contracts/provider.ts`
   (`ModelOption[]`) — **verify every id against the provider's own current API docs**.
   Never write a model id from memory or construct one (e.g. by appending a date). A
   wrong id is a runtime 404 nobody can debug from the settings UI. If you cannot verify
   an id, leave the list empty and say so rather than guessing.
3. Create `src/connections/providers/<id>.ts` exporting a `ProviderSpec`:
   - `settingsSchema`: a Zod schema for the provider's **non-secret** settings (a model
     choice, folder allowlist, whatever). This schema is also what determines
     `configured` for connections with no secret (see `docs`).
   - `test(secret, settings)`: a **cheap real call** — list models, fetch the
     authenticated user, anything that proves reachability and auth without doing
     real work. Don't spend tokens proving a key works.
4. Register it in `src/connections/providers/registry.ts`'s `PROVIDER_REGISTRY`. That's
   the only place that maps `ConnectionId -> ProviderSpec` — nothing else should
   hardcode the pair.
5. Re-export the spec (and its settings schema, if another package needs to build a form
   against it) from `src/connections/index.ts`.
6. No route or test changes are needed — `/api/connections/**` and the "no secret
   escapes" suite are already generic over `connectionIdSchema.options`.

## The write-only guarantee, mechanically

- `readSecret` exists on `CredentialStore` for **other server-side packages**
  (Agent D's resolver, Agent F's composer) to consume a key directly. No route handler
  under `app/api/connections/**` calls it.
- Every response is built by parsing through `connectionStatusSchema.parse(...)`
  (`FileCredentialStore.buildStatus`). That schema has no `secret`/`key`/`token` field,
  and a Zod object **silently strips unrecognized keys** — so even a future bug that
  accidentally spread a raw connection record (which has `secret`) into a response
  object would still come out clean. Don't remove that `.parse()` call to "optimize" it.
- `test()` redacts its own result (`redactSecret`, in `src/connections/store.ts`) before
  it is persisted as `lastError` **and** before it is returned — a provider's error body
  can legitimately echo request state back, so this isn't optional.
- The mandatory test (`src/connections/api-routes.test.ts`) drives every route for every
  `connectionIdSchema` option with a unique secret fingerprint and asserts it never
  appears in any response body, plus that no forbidden key name (`secret`, `apiKey`,
  `key`, `token`) ever appears. It is generic over the registry — a new provider is
  covered automatically, no test to write.

## `docs` is not a normal provider

It has no secret. `configured` is computed from `settingsSchema.safeParse(settings)`
succeeding, not from a stored credential. Its schema (`docsSettingsSchema` in
`providers/docs.ts`) does the real work:

- `root` and `allowlist` are both **required, with no default** — not even a fallback to
  the repo or corpus root. The real target is a personal vault; the safe failure is
  indexing nothing until the user explicitly picks folders in Settings.
- Every allowlisted entry is checked to **exist, be a directory, and resolve inside the
  root** — including a symlink-escape check (`fs.realpathSync` on both the root and the
  resolved entry, not just a string-prefix comparison, which a symlink would defeat).
- `test()` is a filesystem probe, not a network call: it re-validates the settings
  (folders can move after being configured) and counts markdown files.

## Design decisions the implementation spec left to this package

- **REST shape.** The spec names the requirements (`GET` returns status, secrets are
  write-only, settings and secret are separate concerns) but not the route layout. This
  package splits secret and settings into their own sub-resources
  (`[id]/secret`, `[id]/settings`) rather than one combined `PATCH /[id]`, so a client
  can never accidentally bundle a secret write with a settings write in a way that makes
  auditing "did this request carry a secret" harder.
- **`linear` and `typesafe` have no configurable settings** in this POC beyond their
  secret (`typesafe`'s model is pinned per ADR 0002; `linear` isn't scoped to a
  team/project). Both `settingsSchema`s are `z.object({}).strict()`. If a future package
  needs Linear team scoping, add it there — it's additive.
- **Bootstrap-once is a persisted flag (`bootstrapped: boolean` in the store file), not
  file-existence.** File existence alone would let a partially-initialized store (e.g. a
  process crash between creating the file and seeding it) re-run bootstrap on next
  start; gating on the flag means "ran once" survives that case too.
- **In-process write serialization.** `FileCredentialStore` queues read-modify-write
  cycles through a promise chain so two concurrent API calls (e.g. two settings saves)
  can't lose an update to a race. This is **not** a cross-process lock — per ADR 0005,
  this store is a single-caller, localhost file, not a database, and multi-process
  writers are out of scope.

## What this package does not do

- **No encryption at rest.** Deliberate — see the ADR. The store is as safe as the
  laptop it's on.
- **No secret ever reaches a log, a test fixture as a literal committed value, or React
  state.** Test fixtures in this package use fingerprint strings generated at test time
  (`FINGERPRINT-<id>-xxxxxxxxxxxxxxxxxxxx`), not anything resembling a real key.
