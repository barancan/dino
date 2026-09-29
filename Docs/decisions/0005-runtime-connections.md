# ADR 0005 — Connections are configured at runtime, not through env vars

**Status:** Accepted · **Date:** 2026-09-29

## Context

The first draft of the spec put every credential in `.env`: Anthropic, Typesafe, Linear,
and the docs corpus path and folder allowlist. That makes the POC configurable only by
editing a file and restarting, and it makes the two most consequential decisions in the
product — *which model composes* and *which folders get indexed* — invisible.

## Decision

The POC ships a **settings page**. The user configures every connection in the UI:
Anthropic, OpenAI, Typesafe, Linear, and the local document corpus. Providers are a
registry, not a hardcoded pair — adding one is a spec object, not a refactor.

Env vars remain supported as **optional bootstrap only**: read once at first start to
seed the store, never read again afterwards. The settings store is authoritative.

## Rationale

Three things this buys that env vars do not:

1. **The folder allowlist becomes a visible, revocable choice.** The target corpus is a
   personal vault containing journals, a CV and a credentials file. A picker the user
   confirms is safer than an env var someone forgets, and far safer than a default.
2. **Connection health is observable.** Every connection has a "Test" action and a
   status. In a POC integrating a two-week-old model API, "is this thing reachable" is a
   question you ask constantly, and it should not require reading a stack trace.
3. **Model choice becomes an experiment, not a deploy.** Comparing composers across
   providers is the kind of thing this POC exists to learn from.

## Security posture

- **Credentials are write-only through the API.** A `GET` returns presence, a masked
  suffix and health — never a key. Nothing in the settings UI can read a secret back out.
- **Keys are stored server-side**, in a local file with `0600` permissions, gitignored.
  They never reach the browser and never enter React state.
- **We do not encrypt at rest.** A local POC that encrypts a file with a key stored
  beside it is theatre, and we would rather be honest about the threat model than
  perform security. The store is as safe as the laptop it is on.
- **This is a localhost-only posture, and it is a hard boundary.** A file-backed store
  shared by all callers is wrong the moment the app is served to more than one person.
  Deploying beyond localhost requires per-user credential isolation first. Written down
  here so that nobody discovers it by accident.

## Not a contradiction of ADR 0002

Provider *selection* is an explicit user choice, made once, visibly, in settings.
[ADR 0002](0002-jev-direct.md) forbids something different: an **automatic, invisible
failover** that substitutes one provider for another at runtime and hides a failure we
are trying to measure.

The rule that reconciles them: **the system never changes provider on its own.** If the
configured provider fails, that failure is surfaced. It is not routed around.

## Consequences

- `CredentialStore` and `ProviderSpec` become Wave 0 contracts, so every package that
  needs a credential consumes an interface and none of them wait on the implementation.
- Model IDs come from a **server-curated allowlist** — the user picks from tested models
  rather than typing an arbitrary string. Inherited from the predecessor POC's
  `src/ai/models.ts`.
- The composer must stay **model-agnostic across the allowlist**, which constrains how it
  uses tools (see the implementation spec, Agent F).
