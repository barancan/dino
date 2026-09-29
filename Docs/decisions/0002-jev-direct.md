# ADR 0002 — Call Jev directly; no fallback wrapper

**Status:** Accepted · **Date:** 2026-09-29

## Context

Typesafe Jev handles intent classification on the hot path. It emerged from stealth
**two weeks** before this decision: pre-1.0 SDKs, rate limits documented as *"adjusting
dynamically… can change without notice,"* possibly subsidized pricing, no SLA, no
compliance certifications, hosted-only with no self-host option.

The defensive instinct is to wrap it behind an `IntentResolver` interface with an
automatic Claude structured-output fallback.

## Decision

**We do not.** Jev is called directly. A 429, a timeout, or a malformed response surfaces
as a **visible degraded state** — the product drops to rung one and answers in text —
rather than being silently absorbed.

## Rationale

The purpose of this POC is to find out how Jev actually performs on a hot path. An
automatic fallback would mask precisely the failures we are running the evaluation to
observe: we would ship, see acceptable aggregate latency and accuracy, and never learn
what fraction of it was Claude quietly covering for a 429.

This is an instance of a general principle in this codebase: **failures degrade visibly.
No silent fallbacks.** We would rather see the failure than hide it.

## Amendment, 2026-09-29: SDK-level retry counts as a fallback

Agent D set `maxRetries: 0` on the Typesafe client while implementing this, on the
grounds that **a same-model retry quietly succeeding on attempt two masks the true 429
rate just as surely as a fallback model would — one layer further down.**

That is a sharper statement of the rule than the original decision, and it is adopted.
The principle is not "do not substitute another model"; it is **do not hide failure**.
Automatic retry hides it.

Deliberate retry driven by the *user* — a visible "try again" — is fine. Retry the client
performs on its own behalf is not.

## Consequences

- Every resolver call records `latencyMs`, `modelVersion`, and outcome — including
  failures, which are data, not noise.
- The degraded path is a real, designed state with its own UI, not an error boundary.
- Rate-limit exhaustion is user-visible. Accepted for a POC; **revisit before anything
  real ships**, along with ZDR, data residency and an SLA.
- We pin `jev-1.13.0` rather than `jev-latest`, because aliases move and confidence
  thresholds are tuned per version.
