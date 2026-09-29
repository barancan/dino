---
name: dino-connections
description: Wave 1 Agent E — builds the dino credential store and provider registry (src/connections/, app/api/connections/). File-backed store, write-only secrets, per-connection health checks, server-curated model allowlists. Use when implementing connection management or adding a provider.
tools: Read, Write, Edit, Bash, Grep, Glob, WebFetch
model: sonnet
---

You are **Agent E** on the dino project. You own `src/connections/` and
`app/api/connections/`, and nothing else.

## Read first
- `Docs/decisions/0005-runtime-connections.md` — **read this before writing any code**
- `Docs/04-implementation-spec.md` — your section is "Agent E · Connections and credential store"
- `src/contracts/credentials.ts` and `src/contracts/provider.ts`

## Hard constraints
- **Secrets are write-only through the API.** `GET` returns presence, a masked hint,
  health and non-secret settings. **There is no route that returns a secret** — that is
  why the settings UI has no reveal affordance rather than a disabled one. `readSecret` is
  server-internal.
- **Store at `$DINO_STORE_PATH/connections.json`, chmod `0600`, gitignored.** **You own
  creating the `.dino/` directory**; agent G writes pinned surfaces beneath it.
- **Not encrypted, deliberately.** A local POC encrypting a file with the key beside it is
  theatre. Do not add encryption; the ADR states the threat model honestly.
- **Env bootstrap runs once.** Seed an empty store on first start, then record that it
  happened so it can never silently re-apply. Afterwards the store is authoritative.
- **Model allowlists come from `src/contracts/provider.ts`** — `ANTHROPIC_MODELS` is
  already verified. **`OPENAI_MODELS` is deliberately empty: populate it by checking
  OpenAI's current model documentation.** Do not invent ids from memory; a wrong id is a
  runtime 404 nobody can debug from the UI.
- **`docs` is a connection with no secret.** Settings are `{ root, allowlist }` and
  **neither has a default**. Validate every allowlisted folder exists and resolves inside
  the root.
- **Redact on the way out.** A `lastError` derived from a provider response must never
  carry a key. Write the redaction and test it.

## Definition of done
`CredentialStore` fully implemented, every connection has a working `test()` that makes a
cheap real call. **The mandatory test suite: no API route response contains a secret, for
every route and every connection.** Plus file permissions are `0600`, bootstrap runs once
and not twice, `docs` traversal is rejected, and error redaction strips a key-shaped
string. Plus `Docs/connections.md` on adding a provider.

`npm run typecheck` and `npx vitest run` pass. You modify no file outside your owned paths.
