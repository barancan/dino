# dino — Architecture

## The stack

```
  input event ─ typed text │ manipulation intent │ ambient trigger
        ↓
  ┌─ INTENT RESOLVER ────────────────────────────────┐   hot path, every event
  │  Jev · event → { mode, rung, continuity, slots } │   target p95 <100ms
  │  each answer carries a calibrated confidence     │
  └──────────────────────────────────────────────────┘
        ↓                         ↓
   known intent                needs reasoning
   patch directly              ┌─ SURFACE COMPOSER ── Claude ──┐
   (no LLM call)               │  strict tools + structured     │
                               │  outputs → surface PATCH       │
                               └────────────────────────────────┘
        ↓
  ┌─ SURFACE STATE ──────────────────────────────────┐
  │  flat component list + separate data model       │
  │  patches: addComponent │ updateProps │ updateData│
  └──────────────────────────────────────────────────┘
        ↓
  ┌─ CAPABILITY PACK ────────────────────────────────┐
  │  T1 match primitive → T2 extend via props →      │
  │  T3 synthesize, sandboxed, promoted on approval  │
  │  data adapters · permitted actions · det. core   │
  └──────────────────────────────────────────────────┘
```

**The two-tier model split is the whole cost and latency story.** Most events never
reach Claude. Clicking a filter resolves to a known intent and patches the data model in
tens of milliseconds. Claude is invoked only to compose something new or explain
something.

## Technology choices

| Choice | Rationale |
|---|---|
| **Next.js 16 App Router, React 19, TS strict, Tailwind v4** | Matches the `taxfix-assistant` POC, so the team carries its conventions forward |
| **Vercel AI SDK UI (`useChat`) with typed tool parts** | *Not* AI SDK RSC — see [ADR 0001](decisions/0001-no-rsc.md) |
| **Claude, strict tool use + structured outputs** | Schemas compile into a grammar constraining token generation; schema-violating props become unemittable |
| **Typesafe Jev, pinned to `jev-1.13.0`** | Calibrated classification on the hot path — see [ADR 0002](decisions/0002-jev-direct.md) |
| **Zod as the single schema source** | JSON Schema is *generated* from Zod, never hand-maintained. taxfix carries two hand-written mirrors that can drift; we will not repeat that |

## Surface state

Adopted from Google's A2UI design, which the field took two years to converge on: a
**flat component list with ID references** plus a **separate data model**. Not a nested
tree.

```ts
type ComponentId = string;
type DataPath = string;          // "/cohorts/churned/count"

interface SurfaceComponent {
  id: ComponentId;
  type: string;                  // key into the component catalog
  props: Record<string, unknown>;// validated against the catalog entry's Zod schema
  children?: ComponentId[];      // ID references — never structural nesting
  slot?: string;
}

interface SurfaceState {
  id: string;
  mode: Mode;
  root: ComponentId;
  components: Record<ComponentId, SurfaceComponent>;   // flat
  data: Record<string, unknown>;                       // separate layer
  provenance: Record<DataPath, SourceRef[]>;           // every value traceable
  revision: number;
}
```

**Why flat:** a model can add or revise one component by ID without rewriting the
enclosing structure. Nested trees force a rewrite of every ancestor to change a leaf,
which is precisely the regeneration behaviour that produces the 37.3% episode collapse.

**Why the data model is separate:** it makes the common case structurally cheap.
Filtering, drilling, and re-scoping change *values* — the component graph never moves.

## Patches

```ts
type SurfacePatch =
  | { op: "addComponent";    id: ComponentId; component: SurfaceComponent;
                             parent?: ComponentId; index?: number }
  | { op: "updateProps";     id: ComponentId; props: Record<string, unknown> }
  | { op: "removeComponent"; id: ComponentId }
  | { op: "moveComponent";   id: ComponentId; parent: ComponentId; index: number }
  | { op: "updateData";      path: DataPath; value: unknown }
  | { op: "setMode";         mode: Mode };
```

Rules the reducer enforces:

1. **`updateData` never restructures.** It is the cheap path and must stay cheap.
2. **Every patch is invertible.** The reducer returns the applied state *and* the inverse,
   as `readonly SurfacePatch[]`. Undo is free, and it is how we property-test the engine.

   The inverse is a **list, not a single patch**, and the reason is worth knowing: an
   `updateData` that auto-vivifies several levels *and* carries `sources` has to be undone
   at two different paths at once — the shallowest diverging point for the value, so no
   scaffolding is left behind, and the patch's own literal path for provenance, which is a
   flat dictionary unrelated to `data`'s nesting. One `{path, value, sources}` tuple cannot
   say both. The two steps are safe in either order, because the shallower one is always a
   full replace that supersedes the deeper one. Almost always length 1.

   To undo a batch, apply `[...inverse].reverse()`.
3. **A patch that references an unknown `ComponentId` is rejected**, not coerced.
4. **Props are validated against the catalog schema before application.** An invalid
   patch never reaches the renderer.
5. **Patches apply atomically in batches.** A batch that fails validation applies none
   of its members — no half-built surfaces.

## The Intent Resolver

Jev takes one `state` plus a map of named `questions` and evaluates every question
against that state **in parallel, independently**. Unlike an LLM — where field 3 of a
JSON schema is autoregressively conditioned on fields 1 and 2 — no answer contaminates
another. Their published benchmark: 13 questions in one batched call at 0.27s versus
2.71s serial.

So we ask everything at once:

```ts
const questions = {
  mode:       choice("What is the user trying to do?", MODES),
  rung:       choice("How much interface does this warrant?", RUNGS),
  continuity: choice("How should this relate to what is on screen?", CONTINUITY),
  scope:      choice("Which data source does this concern?", activePackIds),
  // ...slot extraction
};
```

```ts
interface Classification<T extends string> {
  choice: T;
  probabilities: Record<T, number>;   // sums to 1
  confidence: number;                 // calibrated
}

interface IntentResult {
  mode:       Classification<Mode>;
  rung:       Classification<Rung>;
  continuity: Classification<Continuity>;
  scope:      Classification<string>;
  slots:      Record<string, string | null>;
  latencyMs:  number;
  modelVersion: string;               // pinned, recorded on every call
}
```

### Confidence is the gate

Principle 3 — *the hard problem is deciding not to generate* — becomes a measured
threshold rather than a heuristic:

| Signal | Behaviour |
|---|---|
| High confidence | Take the canvas |
| Medium | Offer the surface; do not impose it |
| Low | Stay on rung one; answer in text |
| Strong runner-up (>0.25) | Pre-warm the alternate surface, or render it as a visible affordance |

The runner-up probability is a UI primitive nobody currently has. It is the honest,
renderable version of *"I am not sure what you meant."*

**Thresholds are per-question and empirical.** They do not transfer between question
types — Typesafe's own example shows the same question scoring 0.22 as a Noul and 0.99
as a Choice. Every threshold must come from our own confidence-vs-accuracy curve, and
must be re-derived on every model version bump.

### State projection — an architectural requirement, not an optimization

Typesafe's documentation contradicts itself on context rot. The introduction says added
questions do not cause it (true — that immunity is *across questions*). The jaggedness
page admits *"accuracy falls as the state grows with content unrelated to the
decision."*

Therefore the resolver sends a **compact projection**, never a transcript dump:

- the current utterance or a serialized manipulation event
- a summary of the surface: mode, component types present, active scope
- the last N resolved intents, as labels only

Anything else is unrelated content that degrades the classification we are paying for.

### Security posture

**User text in `state` is adversarial.** Prompt injection is vendor-acknowledged and
unfixed: *"an injected instruction can move the answer."*

This is survivable only because of where intent sits in the architecture: **an intent is
a suggestion to our own router, never an authorization.** Combined with approval-gated
actions, an injection can misroute a *view* but can never cause an *effect*. That
property must be preserved by anything built on top of this.

The key never reaches the browser. All calls proxy through our server route — the JS
SDK's browser flag is named `dangerouslyAllowBrowser`, and we take the hint. That hop
is part of the latency budget.

## The component model

**The model must never imagine a component from scratch when one already fits.** Three
tiers, tried strictly in order.

```
  need a component
        ↓
  Tier 1: Jev Choice over catalog ──── high confidence ──→ use it
        ↓ low confidence, no runner-up
  Tier 2: can primitives + props express it? ──── yes ──→ configure & compose
        ↓ no
  Tier 3: synthesize from primitives only
        ↓
  sandboxed · provisional · schema'd
        ↓
  human approval ──→ promoted to Tier 1, available to every future turn
```

### Tier 1 — Match

A catalog of hand-authored primitives: accessible, Zod-schema'd, design-system-native.
**The composer's first move is always retrieval, not generation.**

Selection is a Jev `Choice` over the catalog — comfortably inside the 255-option ceiling
— which yields a probability distribution over candidate components for free.

### The emit convention

A `fastPath` receives `(payload, state)` — but a primitive rendered twice on one surface
needs to know *which instance* was touched. The convention, adopted from agent C's
implementation and binding on agents F and G:

> **The shell passes the emitting component's own id back through
> `payload.componentId`.**

Written down because C adopted it consistently in code and it existed nowhere else. A
convention that lives only in one package's comments is an integration bug waiting for
whoever wires the other side.

**Two components deliberately have no `fastPath`, and the reasoning generalizes:**

- `DraftEditor.submit` — proposing content must reach the resolver. A draft that applied
  itself would bypass the approval gate.
- `SecretField.replace` — **a secret must never become a `SurfacePatch`.** Patches are
  pinned, exported and logged. Only `toggleReplace`, which is pure UI state, gets a fast
  path.

That second one is the sharper rule: **the patch stream is a persistence and export
channel, not just a rendering mechanism.** Anything that must not be written down must
not become a patch.

### Tier 2 — Extend

Most apparent "new components" are existing ones configured differently. Primitives
expose deliberately **wide, schema-constrained prop surfaces**: variants, density,
slots, column definitions, groupings, empty states, sort and filter affordances.
Composition and layout arrangement also live at this tier.

> **Design rule.** When a synthesis request recurs, the correct fix is almost always to
> widen a Tier 1 prop surface — not to accept a Tier 3 component.

### Tier 3 — Synthesize

Only when a genuine need cannot be constructed from primitives.

| Constraint | Why |
|---|---|
| May **only import Tier 1 primitives** | Carries accessibility, theming and keyboard behaviour through generated code — the exact failure the W4A study measured |
| Must declare a Zod prop schema and a name | It is a library citizen or it is nothing |
| Runs **sandboxed and marked provisional** until reviewed | Untrusted until a human says otherwise |
| **Promotion is an approval** | Same consent primitive as actions: the agent proposes, the human disposes |

**The trigger is a calibrated signal, not a guess.** Low Jev confidence on the Tier 1
match *with no strong runner-up* is the evidence that nothing in the catalog fits.

**The library ratchets.** Every promotion makes the next synthesis less likely. Synthesis
rate is a health metric that should trend toward zero per domain; a persistent rate in
one area means a Tier 1 prop surface is too narrow, which is actionable rather than
mysterious.

## Capability Pack contract

A pack is a folder plus one registry line — the `taxfix-assistant` extension seam,
widened. That POC built the registry and then stopped at
`const activeSkill = SKILLS[0]!; // intent routing later`. This is that TODO,
generalized.

```ts
interface CapabilityPack {
  id: string;
  adapters: DataAdapter[];      // real connectors; supply typed records
  catalog: ComponentCatalog;    // three-tier
  modes: ModeBinding[];         // which components serve which mode
  actions: ActionSpec[];        // proposable intents, each requiring approval
  core: DeterministicCore;      // owns anything material; imports no React, no SDK
}
```

Two packs in the demo:

- **Linear** — issues, projects, cycles, comments, status history. Real API.
- **Docs** — local markdown over an **allowlisted** folder set. Lexical retrieval
  first, following taxfix's `src/domain/knowledge/retrieve.ts`; no vector DB is
  warranted at this corpus size (~200 documents).

## The client/server boundary

`src/connections` transitively pulls in `@typesafe-ai/sdk`, `@linear/sdk` and `node:fs`.
**None of that may enter a `"use client"` component**, and importing the package barrel
from client code drags all of it in.

The rule, discovered by agent I while building the settings page:

> **Client components import display data from `@/contracts` only.** `@/contracts` is pure
> Zod and safe for the browser bundle. `@/connections`, `@/packs` and `@/resolver` are
> server-only.

The concrete proof that it holds is that **`/settings` prerenders statically**. If
server-only code leaks into a client component, that build step is where it shows up — so
a static `/settings` in the build output is the regression test, and it costs nothing.

This is also why verifiable data belongs in the contracts rather than in the server
packages: a settings UI needs model names, context windows and pricing, and it must be
able to get them without reaching across the boundary.

## Latency budget

Budgeted per stage, not globally — a blanket p95 is wrong for at least one stage, and
LLM latency is a function of output length.

| Stage | Target |
|---|---|
| Intent resolution (incl. our proxy hop) | p95 < 400ms — *revised 2026-10-01 after the first live run: p50 269 / p95 390ms from Berlin. The vendor's 114ms was measured on the US West Coast; the original budget was written for someone else's geography. Still an order of magnitude under any frontier-model turn.* |
| Manipulation → patch applied (no LLM) | < 50ms |
| First skeleton rendered | < 1.5s |
| Full composed surface | < 4s |

The skeleton is rendered from **partial tool arguments** (`input-streaming` tool-part
state), before any result exists. The frame appears while the data is still arriving.

## What the MONITOR slice established

Three things the slice discovered by building rather than by specification. Full account
in `Docs/composer-shell.md` on `feature/poc-implementation` (the parked build).

**The cold start needs no model at all.** "Precompute so open is instant" turned out to
mean something stronger than caching: the shell builds the entire first-paint
`SurfaceState` **deterministically** from the pack's `AttentionItem[]`, in an async Server
Component. No Claude, no Jev, no HTTP round trip. The composer's job starts at turn two.

That is better than the design asked for. The first thing a user sees is now not merely
fast — it is **incapable of being wrong**, because no inference produced it. The attention
rules are deterministic, so the riskiest screen in an ambient product has no model in its
path.

**Nobody owned the tree walk.** Something has to read `children` and `slot` and decide
layout, and no contract assigned it: the surface engine has no React, and the primitives
deliberately do not reference each other. It landed in `src/shell/SurfaceRenderer.tsx` by
elimination. Written down because the next renderer — the exporter — must reuse it rather
than write a second one that drifts.

**Failure lives outside `ComposeOutcome`.** Route-layer failures (`not_configured`,
`unsupported_mode`, `provider_unreachable`) are carried by a `ComposeFrame` wrapper rather
than by widening the frozen contract. `ComposeOutcome` describes what the composer
produced; it does not describe whether the request survived.

## Surface lifecycle

Surfaces are **ephemeral by default**. Back and forward work within a session; nothing
survives a close unless the user pins it.

**Pinning** serializes the surface (state, provenance, mode, revision) to the local store
and names it. A pinned surface reopens exactly as it was, then goes live again against
current data.

Ephemeral-by-default rather than auto-save because most surfaces are thinking, not filing,
and a workspace that keeps everything becomes a graveyard inside a week. **What gets
pinned is signal** — the surface-level expression of the same ratchet that governs the
component library.

## Live data

The canvas shows real data, and that data moves. Decision and rationale in
[ADR 0006](decisions/0006-live-data-with-interaction-freeze.md); the mechanics:

- Adapters detect change (polling at a configurable interval — webhooks need a public
  callback URL, which a localhost POC does not have) and emit **patches**.
- The shell holds a **patch queue** that drains when no interaction is active and holds
  while the user is hovering, selecting or mid-manipulation.
- Primitives **report interaction begin/end**. This is a Tier 1 contract obligation.
- Changed values are **marked, not silently swapped**. Components bound to deleted records
  are flagged, never removed from under the user. Sort order never changes under an active
  pointer.

### Canonical record paths

An adapter emits `SurfacePatch[]`, but it has no visibility into which surface is showing
its records or which components are bound to them. The convention that resolves this,
adopted from agent B's implementation:

```
/packs/<packId>/records/<recordId>
```

Adapters write `updateData` at that path and know nothing further. Components bind to it
through the data layer. A record that disappears upstream gets `fields.deletedAt` merged
in rather than being dropped, so a bound component can flag it instead of vanishing from
under the user (ADR 0006).

This is the separate-data-model payoff arriving exactly where it was supposed to: because
values live apart from structure, a source of change needs to know nothing about layout.

The architectural payoff: **an external change and a user manipulation are the same
primitive.** Both are patches against the same state. Liveness needs no new machinery — it
exercises the machinery that already exists.

## Export

Any surface exports to **one self-contained HTML file**. See
[ADR 0007](decisions/0007-exportable-surfaces.md).

```
export bundle = frozen SurfaceState (JSON)
              + provenance map + "as of" timestamp
              + the patch reducer          (pure, no deps)
              + primitives actually used   (tree-shaken from the catalog)
              + design tokens              (inlined CSS)
              + fonts                      (subset + inlined, else system fallback)
```

Everything that does not need a model keeps working — `fastPath` is pure
`(payload, state) → patches`, so filter, sort, expand and drill survive the trip. Anything
requiring the resolver or composer is absent, not broken.

Constraints that follow: no network calls of any kind; Linear provenance links resolve
while local vault paths render as labelled references rather than links that pretend to
work; the user sees what the file contains and confirms before it is written; a few MB
budget.

## Connections and configuration

**Every connection is configured at runtime in the app, not through environment
variables.** See [ADR 0005](decisions/0005-runtime-connections.md). The settings page
covers Anthropic, OpenAI, Typesafe, Linear and the local document corpus. Env vars are
optional bootstrap only — read once to seed an empty store, never again.

```ts
type ConnectionId = "anthropic" | "openai" | "typesafe" | "linear" | "docs";

interface CredentialStore {
  status(id): Promise<ConnectionStatus>;      // presence, masked hint, health — no secret
  setSecret(id, secret): Promise<void>;
  setSettings(id, settings): Promise<void>;
  readSecret(id): Promise<string | null>;     // server-internal only
  test(id): Promise<{ ok: boolean; detail: string }>;
}
```

**Secrets are write-only through the API.** A read returns presence, a masked suffix and
health — never a key. No route exists that could serve one, which is why the settings UI
has no reveal affordance rather than a disabled one.

Keys are stored server-side in a local file at `0600`, gitignored, **not encrypted**. A
local POC that encrypts a file with the key sitting beside it is theatre; we would rather
state the threat model than perform security. **This is a localhost-only posture and a
hard boundary** — a shared file-backed store is wrong the moment the app serves more than
one person.

**Providers are a registry**, each with a **server-curated model allowlist**. The user
picks a model; they never type an id. Two consequences for the composer:

- It must work across the whole allowlist, which rules out forced tool choice (a 400 on
  some current models) and hardcoded thinking configuration (the shape differs per model).
- **Provider selection never changes by itself.** A configured provider that fails
  surfaces that failure; it is not routed around. That is what keeps ADR 0005 consistent
  with [ADR 0002](decisions/0002-jev-direct.md) — an explicit user choice is not a silent
  fallback.

The **document corpus is a connection too**, with no secret: its settings are a root plus
an explicit folder allowlist. **Neither has a default.** Until the user picks folders,
nothing is indexed — the target corpus is a personal vault, and the safe failure is
indexing nothing.

## Invariants

1. The deterministic core imports no React, no provider SDK, no storage client.
2. Every model output passes a Zod gate before it can touch surface state.
3. The model classifies, extracts, and arranges. It never decides anything material.
4. Citations resolve against a closed allowlist; unknown source ids are dropped.
5. Model confidence can only ever suppress. It never promotes.
6. Widgets propose; the user approves — for side effects and library growth alike.
7. Failures degrade visibly. No silent fallbacks, and never an automatic provider
   switch.
8. Secrets are write-only through every API. Nothing is indexed that the user did not
   explicitly choose.
