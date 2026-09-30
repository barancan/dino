# ADR 0009 — dino is a runtime a developer installs, not an app

**Status:** Accepted · **Date:** 2026-09-30

## Context

Everything before this ADR built dino as an application — a PM workspace — with a
"framework" somewhere inside it. [ADR 0008](0008-vertical-slice-before-fan-out.md) and
[`05-scope-review.md`](../05-scope-review.md) record how that went: twelve work packages
for a proof of concept, and an "extension seam" (`CapabilityPack`) that turned out to be
referenced exactly once, by its own definition.

The reframe: dino is **the thing a developer installs to build their own app's UI.** Three
stages — classify intent, decide what to show and how, guide the rendering. The developer
supplies the component catalog, the display principles, the models, and tools. The PM
workspace is set aside on `feature/poc-implementation` as a reference; it does not become
an example, because the first example must be a *different* domain to prove generality.

## Decision

**dino is a runtime.** Something an app runs *with*: configured once, fed input events, it
owns a piece of state (the surface) and drives that state from intent. The physics-engine
analogy is exact — the developer supplies the bodies and the rules; the engine maintains
the world. Not a framework: it does not dictate app structure beyond how components are
authored.

Shape, in outline (full design in the approved plan of 2026-09-30):

- **`@dino/core`** — headless, zero React. Contracts generic over the developer's intent
  taxonomy `I`, captured once by `defineIntents()` and inferred everywhere, defaulting to
  `string`. The patch engine, catalog, confidence gate, interaction freeze and
  manipulation dispatch at the root; `createDino()`, the resolver, the composer loop and
  request handlers under `./server`, whose `exports` carry `"browser": null` so a client
  import fails at bundle time.
- **`@dino/react`** — `DinoProvider` (the runtime loop), `DinoSurface` (the renderer over
  developer-declared regions), `DinoComposer` (optional default input, rail and approval
  UI), hooks, and a starter primitive kit.
- **Tools, developer-supplied, for both fetching and actions.** The composer runs a
  bounded tool loop. An action tool's `run` is never wired to the model; its only caller
  is `proposals.approve()`, reached only by an explicit user request. Structural, not
  prompt discipline.
- **Display principles** are typed config (escalation policy, density, layout regions,
  tokens) plus a prose block the composer reads. The prompt's architectural invariants —
  provenance on every value, must-call-the-tool — stay non-overridable.

## Decisions this revises

| Earlier | Now | Why |
|---|---|---|
| [ADR 0002](0002-jev-direct.md): call Jev directly, no wrapper | Classifier is **pluggable**, Jev the shipped default | "No wrapper" was about measuring one vendor for a demo. The real rule — no *silent* fallback — stays. |
| [ADR 0005](0005-runtime-connections.md): runtime credential store, settings page | **Dropped from core.** `apiKey: string \| (() => Promise<string>)` | A library's host owns its keys. The settings page was a demo-app feature; a host that has one plugs it in through the resolver form. The security rules survive as constraints on `./server`. |
| Four escalation rungs | **Three**: `text`, `card`, `takeover` | `inline` was never implemented anywhere. Its one real use — a small action from a sentence — is an `ActionProposal` on a `text` answer. |
| Rungs developer-defined like intents | **Fixed library enum; policy configurable** | A rung names what the shell does mechanically. Every developer would otherwise reimplement the gate. |
| Anthropic server-side `fallbacks` (a claude-api default) | **Refused** | A refusal silently rerouted to another model is the invisible provider switch ADR 0002 forbids. It becomes a typed, visible failure. |

## Consequences

- The success criterion is no longer "faster to an action". It is: **a developer with
  their own catalog gets a working intent-driven UI without reading dino's source.** The
  first developer is us; the first example is a kitchen pantry on local JSON.
- `MODES`, `ConnectionId`, `AttentionItem` and `CapabilityPack` leave the contracts. Data
  sources cease to exist as a dino concept — they were tools all along.
- Work proceeds by vertical slice per ADR 0008: the coupled set (`createDino` config ↔
  resolver questions ↔ composer prompt/loop ↔ client) is built as one piece. `DinoConfig`
  is frozen at M3, not before.
- Deferred with a seam kept, each: OpenAI composer, Tier 3 synthesis, export, pinning, the
  runtime credential store, non-Next handler adapters, non-React bindings.
