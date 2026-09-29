# dino — Implementation Spec (POC)

**Audience:** implementation agents working in parallel, and the engineer reviewing them.
**Prerequisite reading:** [`00-concept.md`](00-concept.md) and
[`01-architecture.md`](01-architecture.md). Do not start a package without them.

---

## Agent protocol

These rules exist because parallel builds fail on merge collisions and drifting
interfaces, not on hard problems.

1. **You own a path set. You write nothing outside it.** If you need a change in someone
   else's path, stop and raise it — do not reach across.
2. **`src/contracts/` is frozen after Wave 0.** Compile against it. If a contract is
   genuinely wrong, stop and raise it; a contract change invalidates other agents' work
   in flight.
3. **Zod is the single schema source.** Derive TypeScript types with `z.infer`. Never
   hand-maintain a parallel JSON Schema — the predecessor POC carries two mirrors that
   drift.
4. **Work against fixtures, not against other packages.** Every package ships its own
   fixtures so it can be built and tested before its dependencies are complete.
5. **Tests ship with the package, not after it.** A package with no tests is not done.
6. **No `any`. No `@ts-expect-error` without a comment naming the reason.** TS strict is
   on.
7. **Do not add dependencies** beyond those listed for your package without raising it.
8. **One branch per package**, named `wave<N>/<letter>-<name>` (e.g. `wave1/a-surface`).
   Commit early, commit often, never force-push a shared branch.
9. **If you finish early, do not expand scope.** Improve tests or write docs for what you
   built.
10. **No secret ever reaches the browser, a log line, a test fixture, or a commit.**

## Dependency graph

```
  Wave 0 ── contracts (blocking)
     │
     ├── A surface engine ────────┐
     ├── B data adapters ─────┐   │
     ├── C primitives ────────┼───┼──┐
     ├── D intent resolver ───┤   │  │
     └── E connections ───────┘   │  │
                    │             │  │
  Wave 2            ├─────────────┴──┴── F composer
                    ├──────────────────── G app shell + ambient  (action port → K)
                    ├──────────────────── H eval harness
                    ├──────────────────── I settings UI        (needs C + E)
                    └──────────────────── J export             (needs A + C)
                                              │
  Wave 3                                      ├── K actions + approval
                                              └── L synthesis + promotion  (needs K)
```

**Critical path:** `contracts → A → F/G`. B, C, D, E and H parallelize off it.

Wave 1 is fully disjoint because every package that needs a credential consumes the
`CredentialStore` **interface** from contracts and ships a fixture implementation. Only E
implements it for real.

## Repo layout

```
dino/
├── app/
│   ├── api/resolve/route.ts        # D
│   ├── api/compose/route.ts        # F
│   ├── api/packs/[pack]/route.ts   # B
│   ├── api/connections/**          # E
│   ├── api/export/route.ts         # J
│   ├── settings/page.tsx           # I
│   ├── spec/page.tsx               # C — component spec page
│   └── layout.tsx  page.tsx        # G
├── src/
│   ├── contracts/                  # Wave 0 — FROZEN
│   ├── surface/                    # A
│   ├── packs/{linear,docs}/        # B
│   ├── ui/                         # C
│   ├── resolver/                   # D
│   ├── connections/                # E
│   ├── composer/                   # F
│   ├── shell/                      # G
│   ├── settings/                   # I
│   ├── export/                     # J
│   ├── actions/                    # K
│   └── synthesis/                  # L
├── evals/                          # H
└── Docs/
```

## Configuration

**Connections are configured in the app, not in the environment.** See
[ADR 0005](decisions/0005-runtime-connections.md). The settings page is where the user
sets up Anthropic, OpenAI, Typesafe, Linear and the local document corpus.

Env vars are **optional bootstrap only** — read once at first start to seed an empty
store, never read again. The store is authoritative.

```bash
# all optional; seeds the store on first run only
ANTHROPIC_API_KEY=
OPENAI_API_KEY=
TYPESAFE_API_KEY=
LINEAR_API_KEY=
DOCS_ROOT=
DOCS_ALLOWLIST=          # comma-separated subfolders

DINO_STORE_PATH=         # default: ./.dino  (gitignored)
```

**Local store layout.** Agent E owns creating `.dino/` with correct permissions; other
packages write beneath it and must not create it themselves.

```
.dino/
├── connections.json     # E — secrets + settings, chmod 0600
└── surfaces/            # G — pinned surfaces, one JSON per surface
```

> **Security, and it is not negotiable.** Secrets live server-side only. The settings API
> is **write-only for secret values** — a read returns presence, a masked suffix and
> health, never a key. No secret enters React state, a log line, a test fixture, or a
> commit. The docs corpus has **no default root and no default allowlist**: until the user
> picks folders, nothing is indexed. The target vault contains personal material and a
> credentials file.

---

# Wave 0 — Contracts (blocking, one agent)

**Owns:** `src/contracts/**`, `package.json`, `tsconfig.json`, `vitest.config.ts`
**Deps:** `zod`
**Produces:** everything below. Nothing else starts until this merges.

Scaffold Next.js 16 / React 19 / TS strict / Tailwind v4 / Vitest, then write the
contracts. Zero implementation logic.

**The convention, settled during Wave 0:** *data* contracts get Zod schemas with inferred
types; *behavioural* contracts stay TypeScript interfaces. Zod earns its place where data
crosses a boundary and must be gated — model output, stored state, API payloads, patches.
It cannot meaningfully validate a function table like `DataAdapter.fetch`, and pretending
otherwise produces ceremony rather than safety. Zod remains the single source: derive with
`z.infer`, never hand-maintain a parallel JSON Schema.

### `src/contracts/surface.ts`

```ts
export const MODES = ["LOCATE","MONITOR","INVESTIGATE","COMPARE","SYNTHESIZE","DRAFT"] as const;
export const RUNGS = ["text","inline","card","takeover"] as const;
export const CONTINUITY = ["extend","replace","beside"] as const;

export type Mode = (typeof MODES)[number];
export type Rung = (typeof RUNGS)[number];
export type Continuity = (typeof CONTINUITY)[number];

export type ComponentId = string;
export type DataPath = string;                    // "/cohorts/churned/count"

export interface SourceRef {
  packId: string;
  recordId: string;
  label: string;
  href?: string;
}

export interface SurfaceComponent {
  id: ComponentId;
  type: string;                                   // catalog key
  props: Record<string, unknown>;
  children?: ComponentId[];                       // ID refs — never nesting
  slot?: string;
  provisional?: boolean;                          // Tier 3, awaiting promotion
}

export interface SurfaceState {
  id: string;
  mode: Mode;
  root: ComponentId;
  components: Record<ComponentId, SurfaceComponent>;
  data: Record<string, unknown>;
  provenance: Record<DataPath, SourceRef[]>;
  revision: number;
}

export type SurfacePatch =
  | { op: "addComponent"; id: ComponentId; component: SurfaceComponent;
      parent?: ComponentId; index?: number }
  | { op: "updateProps"; id: ComponentId; props: Record<string, unknown> }
  | { op: "removeComponent"; id: ComponentId }
  | { op: "moveComponent"; id: ComponentId; parent: ComponentId; index: number }
  | { op: "updateData"; path: DataPath; value: unknown }
  | { op: "setMode"; mode: Mode };
```

### `src/contracts/intent.ts`

```ts
export type InputEvent =
  | { kind: "utterance"; text: string; at: string }
  | { kind: "manipulation"; componentId: ComponentId; action: string;
      payload: Record<string, unknown>; at: string }
  | { kind: "ambient"; trigger: "cold-start" | "data-change"; at: string };

export interface Classification<T extends string> {
  choice: T;
  probabilities: Record<string, number>;          // sums to 1
  confidence: number;                             // calibrated
}

export interface IntentResult {
  mode: Classification<Mode>;
  rung: Classification<Rung>;
  continuity: Classification<Continuity>;
  scope: Classification<string>;
  slots: Record<string, string | null>;
  latencyMs: number;
  modelVersion: string;
}

/** Returned when Jev fails. Degradation is explicit and visible — never a silent
 *  fallback to another model. See ADR 0002. */
export interface IntentFailure {
  failed: true;
  reason: "rate_limited" | "timeout" | "invalid_response" | "network" | "not_configured";
  latencyMs: number;
  detail?: string;
}

export type ResolveOutcome = IntentResult | IntentFailure;

/** Compact projection sent as Jev `state`. NEVER a transcript dump — see
 *  01-architecture.md, "State projection". */
export interface StateProjection {
  event: string;                 // utterance, or the manipulation rendered as a sentence
  surfaceMode: Mode | null;
  componentTypes: string[];      // types present, deduped
  activeScope: string | null;
  recentIntents: Mode[];         // labels only, max 3
}
```

### `src/contracts/credentials.ts`

```ts
export type ConnectionId = "anthropic" | "openai" | "typesafe" | "linear" | "docs";

/** What a read returns. Never contains a secret. */
export interface ConnectionStatus {
  id: ConnectionId;
  configured: boolean;
  maskedHint: string | null;      // "••••4f2a" — last 4 only, or null
  health: "unknown" | "ok" | "failing";
  lastCheckedAt: string | null;
  lastError: string | null;
  settings: Record<string, unknown>;   // non-secret config (model id, folders, ...)
}

/**
 * Secrets are write-only through this interface. There is no `getSecret` on any
 * API route — only server-side callers holding the store may read one.
 */
export interface CredentialStore {
  status(id: ConnectionId): Promise<ConnectionStatus>;
  statusAll(): Promise<ConnectionStatus[]>;
  setSecret(id: ConnectionId, secret: string): Promise<void>;
  clearSecret(id: ConnectionId): Promise<void>;
  setSettings(id: ConnectionId, settings: Record<string, unknown>): Promise<void>;
  /** Server-side only. Must never be reachable from a route handler response. */
  readSecret(id: ConnectionId): Promise<string | null>;
  test(id: ConnectionId): Promise<{ ok: boolean; detail: string }>;
}
```

### `src/contracts/provider.ts`

```ts
export interface ModelOption {
  id: string;                     // exact API model id — never constructed
  label: string;
  contextWindow: number;
  notes?: string;
}

export interface ProviderSpec {
  id: ConnectionId;
  label: string;
  /** Server-curated allowlist. The user picks; they never type a model id. */
  models: ModelOption[];
  defaultModel: string;
  settingsSchema: z.ZodTypeAny;   // non-secret config for this provider
  test(secret: string, settings: unknown): Promise<{ ok: boolean; detail: string }>;
}

export interface ComposeInput {
  intent: IntentResult;
  state: SurfaceState | null;       // null on cold start
  records: DataRecord[];            // already retrieved; the composer does not fetch
  validator: PatchValidator;        // catalog-backed prop validation
  model: string;                    // resolved from settings, not hardcoded
}

/** Tier 3 is out of scope for the composer. On a genuine catalog miss it reports the
 *  need and stops — agent L consumes this later. */
export type ComposeOutcome =
  | { kind: "patches"; patches: SurfacePatch[] }
  | { kind: "synthesis_needed"; need: string;
      bestMatch: { type: string; confidence: number } | null };

export interface ComposerProvider {
  id: ConnectionId;
  compose(input: ComposeInput): AsyncIterable<ComposeOutcome>;
}
```

### `src/contracts/lifecycle.ts`

```ts
export interface PinnedSurface {
  id: string;
  name: string;
  pinnedAt: string;
  state: SurfaceState;              // serialized losslessly
}

/** Emitted by adapters when upstream data moves. Same primitive as a user
 *  manipulation — see ADR 0006. */
export interface ExternalChange {
  packId: string;
  recordIds: string[];
  at: string;
  patches: SurfacePatch[];
}

/** The shell holds patches while this is non-idle. A primitive that does not report
 *  its interaction state will have data change under the user's hands. */
export type InteractionState = "idle" | "hovering" | "selecting" | "manipulating";

export interface ExportManifest {
  surfaceId: string;
  asOf: string;                     // frozen timestamp, prominently rendered
  componentTypes: string[];         // what gets tree-shaken in
  recordCount: number;
  sources: SourceRef[];             // disclosed to the user before the file is written
  bytes: number;
}
```

### `src/contracts/component.ts`

```ts
export type ComponentTier = 1 | 2 | 3;

export interface ManipulationSpec {
  action: string;                                  // "filter" | "expand" | "sort" | ...
  payloadSchema: z.ZodTypeAny;
  /** Renders the manipulation as a sentence — this is literally how
   *  "manipulation is prompting" is implemented. */
  describe: (payload: unknown, ctx: { state: SurfaceState }) => string;
  /** If this returns patches, they are applied directly and the resolver is never
   *  called. This is the <50ms path and the reason most events never reach a model. */
  fastPath?: (payload: unknown, state: SurfaceState) => SurfacePatch[] | null;
}

export interface RenderContext {
  /** The shell holds live patches while this is non-idle (ADR 0006). A component with
   *  any interactive affordance MUST call this, or data will change under the user's
   *  hands. */
  reportInteraction: (state: InteractionState) => void;
  /** How a click becomes a sentence. Emits an InputEvent of kind "manipulation";
   *  the shell tries fastPath first and only resolves if it returns null. */
  emit: (action: string, payload: unknown) => void;
}

export interface ComponentSpec {
  type: string;                                    // unique catalog key
  tier: ComponentTier;
  /** Written for the model, not for humans. Must separate this component from its
   *  neighbours — Jev selects over these. */
  description: string;
  modes: Mode[];                                   // which modes may use it
  propsSchema: z.ZodTypeAny;
  manipulations?: ManipulationSpec[];
  render: (props: unknown, ctx: RenderContext) => ReactNode;
}

/** Lets the surface engine validate props without depending on the UI package.
 *  The catalog implements it; agent A receives it by injection. */
export interface PatchValidator {
  validateProps(type: string, props: unknown):
    { ok: true } | { ok: false; error: string };
}

export interface ComponentCatalog {
  list(): ComponentSpec[];
  get(type: string): ComponentSpec | undefined;
  forMode(mode: Mode): ComponentSpec[];
}
```

### `src/contracts/pack.ts`

```ts
export interface DataRecord {
  id: string;
  packId: string;
  kind: string;                                    // "issue" | "project" | "document"
  title: string;
  updatedAt: string;
  fields: Record<string, unknown>;
  source: SourceRef;
}

export interface DataAdapter {
  id: string;
  kinds: string[];
  fetch(query: DataQuery): Promise<DataRecord[]>;
  get(id: string): Promise<DataRecord | null>;
}

export interface DataQuery {
  kind?: string;
  text?: string;
  since?: string;
  limit?: number;
  filters?: Record<string, unknown>;
}

export interface ModeBinding { mode: Mode; componentTypes: string[] }

/** Deterministic. No model input — see invariant 3. Every item carries the rules that
 *  fired so the UI can say why it surfaced. */
export type AttentionRule =
  | "assigned" | "mentioned" | "review_requested" | "blocking_others"
  | "stale_in_progress" | "due_soon_no_activity" | "stale_in_review";

export interface AttentionItem {
  record: DataRecord;
  rules: AttentionRule[];
  rank: number;
  since: string;                    // when the triggering condition began
}

export interface CapabilityPack {
  id: string;
  adapters: DataAdapter[];
  catalog: ComponentCatalog;
  modes: ModeBinding[];
  actions: ActionSpec[];
  core?: unknown;        // deterministic; imports no React, no SDK, no storage client
}
```

### `src/contracts/action.ts`

```ts
export interface ActionSpec {
  id: string;
  packId: string;
  description: string;
  paramsSchema: z.ZodTypeAny;
  /** Human-readable summary of exactly what will happen. Shown at the approval gate. */
  summarize: (params: unknown) => string;
  execute: (params: unknown) => Promise<ActionResult>;
}

export interface ActionProposal {
  id: string;
  actionId: string;
  params: unknown;
  summary: string;
  status: "proposed" | "approved" | "rejected" | "executed" | "failed";
  proposedAt: string;
}

export interface ActionResult { ok: boolean; detail: string; recordId?: string }
```

**The file set is exactly:** `surface.ts` · `intent.ts` · `credentials.ts` ·
`provider.ts` · `lifecycle.ts` · `component.ts` · `pack.ts` · `action.ts` · `index.ts`.
Contracts import `z` from `zod` and `ReactNode` from `react`; nothing else.

**Done when:** `npm run build` and `npm run typecheck` pass on a scaffold that imports
every contract; every data type has a Zod schema and an inferred type;
`src/contracts/index.ts` re-exports everything; **no type referenced by any Wave 1–3 package is missing** (check
this against the agent sections before declaring done — a gap here blocks five agents); a
`Docs/decisions/` entry is added if any contract deviates from this spec.

---

# Wave 1 — five agents in parallel

## Agent A · Surface engine

**Owns:** `src/surface/**` · **Deps:** `zod`, `vitest` · **No React. No network.**

This is the riskiest piece in the system and it is deliberately provable with zero AI in
the loop. Build it like a data structure library.

**Requirements**

1. `applyPatch(state, patch) → { state, inverse }` — pure, returns the new state and the
   inverse patch.
2. `applyBatch(state, patches[]) → { state, inverse[] }` — **atomic.** If any patch fails
   validation, none apply.
3. `updateData` **may never restructure the component graph.** Enforce it; test it.
4. Reject any patch referencing an unknown `ComponentId`. Never coerce.
5. Validate props against the component schema before application, via an injected
   `PatchValidator`. **This package must not import from `src/ui/`** — the validator is how
   A stays independent of C.
6. `undo(state)` / `redo(state)` over an inverse stack.
7. Provenance is maintained alongside `data` — writing a value without a `SourceRef` is
   allowed but flagged, and the flag is queryable.
8. Serialize/deserialize `SurfaceState` losslessly to JSON.

**Tests — this package carries the highest bar in the repo**

- Unit tests per patch op, including every rejection path.
- **Property test:** for any generated patch sequence, applying it then applying the
  inverses in reverse returns the original state exactly. This is the core guarantee.
- **Property test:** no sequence of `updateData` patches ever changes `components`.
- Round-trip serialization property test.
- Batch atomicity: a batch with one invalid member leaves state byte-identical.

**Done when:** ≥95% line coverage on the reducer, all property tests green over ≥1000
generated cases, and a `README.md` documenting the patch semantics.

## Agent B · Data adapters

**Owns:** `src/packs/linear/**`, `src/packs/docs/**`, `app/api/packs/**`
**Deps:** Linear SDK or `graphql-request`, `gray-matter`, `zod` · **No UI.**

Credentials and the corpus configuration come from `CredentialStore` — **never from
`process.env` directly.** Build against a fixture store; E supplies the real one.

**Linear adapter** — real API, no mocks. Kinds: `issue`, `project`, `cycle`, `comment`.
Map to `DataRecord` with a populated `source` carrying the real Linear URL. Support
`DataQuery` by kind, text, `since`, and filters (team, project, state, assignee, label).
Include status-history where the API exposes it — `INVESTIGATE` depends on it. Handle
pagination and rate limits; surface failures rather than returning empty arrays.

**Docs adapter** — local markdown. Kinds: `document`.

- **Read the root and folder allowlist from the store's `docs` settings.** No default
  root, no default allowlist, no fallback to the corpus root, no "if empty, index
  everything". An unconfigured or empty allowlist indexes **nothing**.
- Reject a configured folder that escapes the root (`..`, symlink traversal). The
  allowlist is a boundary, not a hint.
- Parse frontmatter with `gray-matter`; extract title, headings, and `[[wikilinks]]`.
- **Lexical retrieval, no vector DB** — BM25-style scoring over title, headings, body.
  ~200 documents does not warrant embeddings. Follow the predecessor POC's
  `src/domain/knowledge/retrieve.ts` shape.
- Every returned record carries a `SourceRef` with a resolvable file path.
- Expose `listFolders(root)` for the settings UI's folder picker — directory names only,
  never file contents.

**Attention rules** — deterministic, and they live in the Linear pack's `core`. This is
what the ambient cold start ranks by, so **no model touches it** (invariant 3).

- *Explicit:* assigned to you · mentions you · review requested · you are the blocker on
  something assigned to someone else.
- *Staleness:* in-progress beyond N days without an update · due date approaching with no
  recent activity · in review beyond N days.

Staleness is **computed, never inferred** — that is the whole reason it is allowed to rank
your morning. Thresholds come from settings with sane defaults. Emit `AttentionItem[]`,
each carrying every `AttentionRule` that fired, so the UI can say *why* something
surfaced.

**Change detection** — adapters emit `ExternalChange` with patches. Poll at a configurable
interval; webhooks would need a public callback URL a localhost POC does not have. Diff
against last-seen records and emit **only** what moved — a full re-fetch that re-emits
everything would flood the shell's queue and defeat the interaction-freeze discipline.

**Tests:** Linear adapter against recorded fixtures (record once, commit, never hit the
network in CI). Docs adapter against a fixture corpus, plus explicit tests that **a folder
outside the allowlist is never indexed**, that an empty allowlist yields zero records, and
that a traversal attempt is rejected. Attention rules get a table test per rule with the
originating rule asserted. Change detection emits only deltas, never the whole set.

**Done when:** both adapters satisfy `DataAdapter`, fixtures are committed, the allowlist
and traversal tests pass, and `Docs/packs.md` documents how to add a third pack.

## Agent C · Primitives and design tokens

**Owns:** `src/ui/**`, `app/spec/page.tsx`, Tailwind config
**Deps:** `zod`, `tailwindcss@4`, `clsx` · **Read [`03-design-tokens.md`](03-design-tokens.md) first.**

**Tokens.** One Tailwind v4 `@theme` block implementing every value in the design doc.
Both themes authored explicitly. `body` gets an explicit background. No component
hard-codes a hex.

> **Before building any chart, meter, stat tile or dashboard primitive, load the
> `dataviz` skill.** The data-visualization palette is explicitly *not yet designed* and
> must not be improvised — derive it properly, validated for contrast and colour-vision
> deficiency in both themes. The accent set in the design doc seeds the categorical
> scale; it is not itself a data palette.

**Primitives.** Build the Tier 1 catalog. Each is accessible by construction (semantic
elements, ARIA, keyboard nav, focus management), carries a Zod props schema, and exposes a
**deliberately wide prop surface** — variants, density, slots, column definitions,
groupings, empty states, sort and filter affordances. Widening props is how we avoid Tier
3; design for it.

Minimum catalog, mapped to modes:

| Component | Modes |
|---|---|
| `Prose` | all — rung-one answers |
| `RecordList` | LOCATE, MONITOR |
| `DeltaList` | MONITOR |
| `Timeline` | MONITOR, INVESTIGATE |
| `EvidencePanel` | INVESTIGATE, SYNTHESIZE |
| `AttributeMatrix` | COMPARE |
| `CohortSplit` | COMPARE, INVESTIGATE |
| `MetricTile` | MONITOR, INVESTIGATE |
| `SourceTrace` | INVESTIGATE, SYNTHESIZE |
| `DraftEditor` | DRAFT |
| `ProposalCard` | all — the approval affordance (K wires behaviour; C builds the shell) |

Also build the **settings form primitives** agent I composes with — `SecretField`
(write-only: shows a masked hint and a "replace" affordance, never a readable value),
`ConnectionRow` (status dot, test action, last error), `FolderPicker` (multi-select tree),
`ModelPicker` (select over an allowlist). These are ordinary Tier 1 primitives; I wires
them.

Each component declaring interactivity must also declare its `ManipulationSpec[]`,
including `describe` (renders the manipulation as a sentence) and, where the patch is
unambiguous, `fastPath` (applies patches directly, bypassing the resolver). **`fastPath`
coverage is what keeps p95 under 50ms for direct manipulation — treat it as a
requirement, not an optimization.** It is also what survives into an export, so a
primitive with no `fastPath` is inert in a shared file.

**Live-data obligations** (ADR 0006) — these are contract requirements, not polish:

- **Report `InteractionState`** via `RenderContext.reportInteraction`. A primitive that
  does not will have values change under the user's hands. Hover, selection and drag all
  count.
- **Emit manipulations** via `RenderContext.emit(action, payload)`. That call is how a
  click becomes a sentence; the shell tries `fastPath` first and only resolves when it
  returns null.
- **Mark changed values rather than swapping them silently.** The user must always be able
  to see what moved.
- **Never remove a component whose record was deleted** — flag it as changed. The thing
  someone is reading does not vanish.
- **Never reorder under an active pointer.**

**Export obligations** (ADR 0007) — every primitive must render correctly with no network,
no model, and no dino runtime. Nothing may reach for a font, an image or an endpoint at
render time.

Write `description` fields **for the model, not for humans**: Jev selects over them, so
they must separate each component from its neighbours.

**Spec page** at `/spec`: every primitive, every variant, both themes, side by side on one
screen, rendered against fixtures. A token change must be visually diffable in one view.

**Tests:** a props-schema test per component; an axe assertion per component; a
keyboard-traversal test for every interactive one; a snapshot test of the spec page; and a
test that `SecretField` **cannot** render a secret value even when handed one.

**Done when:** the catalog satisfies `ComponentCatalog`, `/spec` renders in both themes
with no console errors, axe reports zero violations, and every interactive component has
at least one `fastPath` manipulation.

## Agent D · Intent resolver

**Owns:** `src/resolver/**`, `app/api/resolve/route.ts`
**Deps:** `@typesafe-ai/sdk` (zero runtime deps), `zod`
**Read [`ADR 0002`](decisions/0002-jev-direct.md) before starting.**

**Requirements**

1. **Server-side only.** `dangerouslyAllowBrowser` stays false. The route is the only
   path to Jev. The key comes from `CredentialStore.readSecret("typesafe")` — never
   `process.env`, never a request body.
2. **Pin the model version** from the connection's settings, defaulting to
   `jev-1.13.0`. Never `jev-latest` — aliases move and thresholds are per-version.
3. **One batched call, parallel questions:** `mode`, `rung`, `continuity`, `scope`, plus
   slot extraction. Do not serialize into multiple calls.
4. **`buildProjection(event, state) → StateProjection`** — the compact projection. Cap it
   hard: component types deduped, at most 3 recent intent labels, no transcript, no full
   surface dump. **Add a test asserting the serialized projection stays under a fixed byte
   budget.** Context rot is a documented Jev failure mode.
5. **No fallback.** On 429, timeout, malformed response, or an unconfigured connection,
   return `IntentFailure`. Do not retry into another model. Do not silently substitute a
   default intent.
6. Record `latencyMs` and `modelVersion` on **every** call, success or failure, to a
   structured log the eval harness can read. **Never log the projection text** — it
   contains user content.
7. **Treat `state` text as adversarial.** The returned intent is a suggestion to our
   router, never an authorization. Add a test asserting that an injected instruction in
   the utterance cannot produce an action proposal — only a mode.
8. Expose thresholds as **configuration, not constants**, keyed by question. They are
   derived empirically by H and re-derived on every model bump.

**Tests:** unit tests against recorded Jev responses (record once, commit); projection
size budget test; every failure mode returns the correct `IntentFailure.reason`; the
injection test above. **No test may hit the live API in CI.**

**Done when:** `POST /api/resolve` returns `ResolveOutcome` for all three `InputEvent`
kinds, failures are typed and visible, and `Docs/resolver.md` documents the question map
and how to re-tune thresholds.

## Agent E · Connections and credential store

**Owns:** `src/connections/**`, `app/api/connections/**`
**Deps:** `zod` · **Read [`ADR 0005`](decisions/0005-runtime-connections.md) before starting.**

**Requirements**

1. **File-backed `CredentialStore`** at `$DINO_STORE_PATH/connections.json` (default
   `./.dino/connections.json`), created with **`0600`** permissions, gitignored. **E owns
   creating the `.dino/` directory** — G writes pinned surfaces beneath it and must not
   create it. Not encrypted — see the ADR for why we
   are honest about that rather than performing security.
2. **Env bootstrap runs once.** On first start with an empty store, seed from env vars.
   Afterwards the store is authoritative and env is never read again. Record that the
   bootstrap happened so it cannot silently re-apply.
3. **Secrets are write-only through the API.** `GET /api/connections` returns
   `ConnectionStatus[]` — presence, masked hint, health, non-secret settings. There is **no
   route that returns a secret.** `readSecret` is server-internal only.
4. **Provider registry**, not a hardcoded pair. Each provider is a `ProviderSpec` with a
   **server-curated model allowlist**; adding a provider is a new spec object.

   | Provider | Models in the allowlist |
   |---|---|
   | `anthropic` | `claude-opus-5` (default) · `claude-sonnet-5` · `claude-haiku-4-5` · `claude-fable-5-1` |
   | `openai` | a small curated set, mirroring the same shape |
   | `typesafe` | `jev-1.13.0` (pinned default) |

   **Use these model id strings exactly. Never append a date suffix** and never construct
   an id — a wrong id is a runtime 404 the user cannot debug from the UI.
5. **`test(id)` per connection** — a cheap real call that proves reachability and auth.
   Persist `health`, `lastCheckedAt`, `lastError`. This is how the user debugs a POC built
   on a two-week-old API without reading a stack trace.
6. **`docs` is a connection too**, with no secret: its settings are `{ root, allowlist[] }`.
   Validate that every allowlisted folder exists and resolves inside the root. **No
   defaults for either field.**
7. Redact on the way out: a `lastError` derived from a provider response must never carry
   a key. Write the redaction, and test it.

**Tests:** round-trip through the store; **a test asserting no API route response contains
a secret, for every route and every connection**; file permissions are `0600`; bootstrap
runs once and not twice; `docs` path traversal is rejected; error redaction strips a
key-shaped string.

**Done when:** `CredentialStore` is fully implemented, every connection has a working
`test()`, the no-secret-escapes test suite passes, and `Docs/connections.md` documents how
to add a provider.

---

> ### ⚠ Superseded in part by [`05-scope-review.md`](05-scope-review.md)
>
> This spec describes the **full** plan. Most of it is deliberately **cut** from the POC:
> four of six modes, the docs pack, export (J), Tier 3 synthesis (L), the OpenAI provider,
> four of five triage actions, the threshold UI and the cross-model comparison.
>
> The spec is kept intact because it is the design, and because the cut packages may come
> back. **But do not build from it without reading the scope review first** — a framework
> claim is proven by the seam, not by the coverage.

# Wave 2 — sequenced by coupling, not by package

**Read [ADR 0008](decisions/0008-vertical-slice-before-fan-out.md) before starting any of
this.** Wave 1's five-way parallel fan-out worked because its packages were genuinely
independent. Wave 2's are not, so the shape changes:

| Stage | What runs | Why |
|---|---|---|
| **2a, now, parallel** | **I** settings UI · **H** eval harness | Genuinely disjoint; consume contracts five implementations have exercised |
| **2b, then, single package** | **Vertical slice** — `MONITOR` end to end: resolver → composer → shell → rendered surface | F and G share the patch-streaming boundary; neither is testable without assuming the other. Build it once rather than specifying it twice |
| **2c, then, parallel** | **F** remaining modes · **G** remaining shell · **J** export | Against a boundary that exists, reusing the slice's render path |

The package sections below stand as written — they are the specification for *what* each
package must do. ADR 0008 changes *when and together with what* they get built.

---

# Wave 2 packages

## Agent F · Surface composer

**Owns:** `src/composer/**`, `app/api/compose/route.ts` · **Depends on A, C, E**
**Deps:** `ai`, `@ai-sdk/anthropic`, `@ai-sdk/openai`, `zod`

1. **Provider and model come from the store**, via `ComposerProvider` — the user's choice
   in settings, resolved per request. If the configured provider is unreachable, **fail
   visibly. Never switch provider automatically** (ADR 0002 and ADR 0005).
2. **Tools emit `SurfacePatch[]`**, never prose describing a layout.
3. **The composer must work across the whole model allowlist.** This constrains it:
   - **Do not force tool choice.** `tool_choice: "any"` / `{type:"tool"}` returns a 400 on
     `claude-fable-5-1`. Use `tool_choice: "auto"` plus an explicit instruction naming the
     tool, and `strict: true` on the tool definition to keep arguments schema-valid.
   - `strict: true` is a **top-level field on the tool definition**, not on `tool_choice`,
     and requires `additionalProperties: false` with every property in `required`.
   - Structured outputs use **`output_config: { format: ... }`**. The old `output_format`
     parameter is deprecated.
   - **Thinking config differs by model.** Current models take
     `thinking: { type: "adaptive" }`; `claude-haiku-4-5` still takes
     `budget_tokens`. Resolve this per model from the provider spec — do not hardcode one
     shape.
   - Depth is `output_config: { effort: ... }`, **inside `output_config`**, not top-level.
   - **Stream.** Long compositions hit HTTP timeouts otherwise.
   - **No assistant prefill** — removed on current models, returns 400.
4. **Tier 1 first, always.** Component selection is a **Jev `Choice` over the catalog** via
   D's resolver — retrieval before generation, without exception.

   > **Jev cannot extract free text.** It has no generation primitive — only `choice`,
   > `score` and `noul`, all closed-vocabulary. `IntentResult.slots` therefore carries
   > **closed-set labels only**, never a value lifted out of the utterance. Anything
   > needing open extraction ("the Nordic pilot" → a project id) is your job, on the slow
   > path, from the records you were handed. Do not expect the resolver to have done it.

   > **Provider shapes differ.** `ModelOption.thinking` is Anthropic-shaped
   > (`adaptive` / `budget_tokens`). OpenAI uses leveled `reasoning.effort` instead —
   > resolve that yourself per provider rather than assuming the Anthropic split.
5. **Tier 2 next:** configure and compose existing primitives. The composer's job is
   arrangement and prop-filling, not invention.
6. **Tier 3 is out of scope for this package.** On a genuine miss, yield
   `ComposeOutcome` of kind `"synthesis_needed"` with the unmet need and the best
   available match. Agent L consumes it later.
7. **Continuity is honoured.** `extend` emits patches against the existing surface;
   `replace` tears down and rebuilds; `beside` opens a second surface. **`extend` is the
   default and the common case** — a composer that regenerates every turn has failed its
   primary requirement (ADR 0003).
8. **Stream the skeleton from partial arguments** (`input-streaming` tool-part state)
   before results exist. First skeleton under 1.5s.
9. Every rendered value carries provenance. A value with no `SourceRef` is a bug.
10. **Cross-pack evidence merges onto one surface, labelled by origin.** A question like
    "why did the Nordic pilot slip?" draws on Linear issues *and* meeting notes, and both
    land together with visible provenance. Connecting structured work items to the
    unstructured thinking around them is the point of having two packs; the answer often
    lives in a note no issue references.

**Tests:** given a fixed `IntentResult` + `SurfaceState`, assert emitted patches; **assert
that `extend` never emits `removeComponent` for components unrelated to the request**;
schema-gate rejection tests; a latency test against a recorded stream; **a test per
allowlisted model asserting the request shape it receives is valid for that model** (no
forced tool choice, correct thinking shape).

**Done when:** `POST /api/compose` streams patches for all six modes against fixtures,
works on at least two providers, and a multi-turn fixture test shows turn five still
carrying a constraint set in turn one.

## Agent G · App shell and ambient cold start

**Owns:** `app/layout.tsx`, `app/page.tsx`, `src/shell/**` · **Depends on A, B, C**
**Deps:** `ai` (`useChat`), `react`

> **Forward dependency, handled deliberately.** The attention queue's in-place actions come
> from K, which lands in Wave 3. Build the queue with action affordances **rendered and
> visibly disabled**, wired to an injected action port that K implements. Do not stub them
> as silently dead buttons, and do not block on K.

1. **Two surfaces:** persistent canvas (primary) and transcript rail (secondary, warm
   temperature shift per the design doc). The rail is an instrument, not the container.
2. **Ambient cold start, two zones.** The app opens on a composed `MONITOR` surface —
   never a blank box, never an empty text field as the primary affordance.
   - **What needs you:** the attention queue from B's deterministic rules, ranked, each
     item showing *why* it surfaced and **actionable in place** (K supplies the actions).
     Getting from "this needs me" to "I did something about it" without leaving the home
     page is the product's core claim.
   - **Where things stand:** a status rollup for context — cycle health, what moved, what
     is at risk.

   **Precompute on data change and cache**, so open is instant. Do not generate on page
   load.
3. **First-run state.** With no connections configured, the cold start is a legible
   onboarding surface pointing at `/settings` — **not** an error, and not a blank canvas.
   This is the first thing anyone sees; treat it as a designed screen.
4. **Manipulation → intent.** Click handlers emit `InputEvent { kind: "manipulation" }`.
   If the component's `ManipulationSpec.fastPath` returns patches, **apply them directly
   and do not call the resolver.** Otherwise call `ManipulationSpec.describe()` and **put
   the result on `InputEvent.description`** before resolving — you own the catalog and the
   resolver does not, so skipping this drops it to a generic "user performed X on Y"
   string and the classification signal degrades badly. This is the single most important
   wiring in the package.
5. **Render the confidence gate:** high → take the canvas; medium → offer it, do not
   impose; low → stay on rung one in text; strong runner-up (>0.25) → render the alternate
   as a visible affordance.
6. **Degraded state is designed, not an error boundary.** `IntentFailure` produces a real,
   legible state that drops to rung one — including `not_configured`, which points at
   settings.
7. **Escape hatch on every screen**, one keystroke to raw text.
8. Motion per the design doc: word-by-word streaming, press/release asymmetry, progress
   inside the affordance that was touched.
9. **Patch queue with interaction freeze** (ADR 0006). External changes from B arrive as
   patches and apply live — *except* while `InteractionState` is non-idle, when they queue
   and drain on release. **The thing the user is touching never moves while they are
   touching it.** This is the single requirement that makes live data survivable; treat a
   regression here as a P0.
10. **Surface lifecycle.** Ephemeral by default, back and forward within a session, pin to
    keep. A pinned surface serializes to `.dino/surfaces/` and reopens exactly as it was,
    then goes live again against current data.
11. **Export affordance** on every surface, handing off to J. Show the user what the file
    will contain before it is written — same consent primitive as actions.

**Performance note:** with live data, the reducer is on a hot path it was not originally
sized for. If the queue drain ever causes a visible stall, raise it rather than
debouncing around it — the fix belongs in A.

**Tests:** fast-path manipulations never call `/api/resolve` (assert on the spy); each
confidence band renders its correct treatment; every `IntentFailure.reason` renders its
state; first-run with an empty store renders onboarding; keyboard-only traversal of the
whole shell. **Interaction freeze gets a dedicated suite:** patches arriving mid-hover,
mid-selection and mid-drag must not apply until release, and must then apply in order.
Pin/reopen round-trips a surface byte-identically.

**Done when:** the app boots to a composed ambient surface, a click patches the canvas
without a network round trip, and the canvas visibly amends rather than rebuilds across
five turns.

## Agent H · Eval harness

**Owns:** `evals/**` · **Depends on A, B, D** · **Deps:** `vitest`, `playwright`

> Items 9 and 10 below exercise J and G respectively and land once those packages do.
> Everything else is buildable immediately.

**Headline number: turns-to-action.** The product claims it gets you to an action faster;
that is measurable, and it is what we live or die by. **Episode completion is the
integrity check** — fast and wrong is not the goal, and per-turn rates flatter a system
that collapses at turn five.

There is no scripted demo story to eval against. The task set is **broad and drawn from
real work**, because a framework claim is a breadth claim.

0. **Turns-to-action, against a hand-done baseline.** For each task: how many turns and how
   long from cold start to an approved action, versus doing the same thing directly in
   Linear. Report the distribution, not just a mean — the tail is where a tool becomes
   annoying. Tasks span at least: refine an issue, plan a cycle, chase an open question,
   triage the attention queue, prepare an update.

   > **Sequencing.** Approved actions require K, which lands in Wave 3. Until then measure
   > **turns-to-decision-ready** — turns until the surface holds everything needed to act —
   > and record the hand-done baselines, which need no dino at all and should be captured
   > early while the tasks are fresh. The headline number completes when K does; the
   > harness is useful from the day it exists.
1. **Confidence-vs-accuracy curve.** Build a labeled corpus of 200–500 utterances and
   manipulation events drawn from the **real** Linear and docs data, label gold modes, run
   them through D, and **plot confidence against accuracy.** Output the curve, not a single
   number — the gate is the product. Recommend thresholds from it. Track the
   `INVESTIGATE`/`COMPARE` confusion pair specifically.
2. **Multi-turn episodes.** ~20 five-turn tasks over the real corpus, drawn from the
   spread above rather than variations on one narrative, run in a browser against the DOM.
   **Assert the surface still answers the turn-five question.** Report per-turn and
   per-episode rates separately.
2b. **Task coverage breadth.** How many distinct real PM tasks produce a usable interface
   at all. Reported as context, **never optimized against** — breadth alone scores well on
   twenty mediocre surfaces.
3. **Latency, per stage, not global:** resolution p95 <100ms · manipulation→patch <50ms ·
   first skeleton <1.5s · full surface <4s.
4. **Component tiering:** record the T1/T2/T3 split per session. Synthesis rate is the
   long-run health metric and should trend toward zero.
5. **Grounding:** every rendered value traces to a `SourceRef`. A value with no provenance
   fails.
6. **Resolver degradation:** force 429 and timeout; assert visible degradation, never a
   hang and never a silent default.
7. **Cross-model comparison:** run the composer suite against each allowlisted model and
   report quality and cost side by side. Comparing composers is a thing this POC exists to
   learn from — make it one command.
8. **Accessibility:** automated axe per mode, **plus a documented manual screen-reader
   traversal checklist** — automated audits are known to pass pages that fail real users.
9. **Export fidelity:** for a sample of surfaces, export and assert the file renders and
   its `fastPath` interactions still work **with the network disabled**. An export that
   needs the internet is a failed export.
10. **Interaction freeze under load:** drive external changes at a high rate while
    scripted interaction runs, and assert nothing moves under the pointer.

**Done when:** `npm run eval` produces a report leading with **turns-to-action against the
baseline**, followed by the confidence curve, per-turn and per-episode rates, the latency
table, the tier split, breadth and the model comparison; and `evals/README.md` explains how
to add a task.

## Agent I · Settings UI

**Owns:** `app/settings/page.tsx`, `src/settings/**` · **Depends on C, E**
**Deps:** `react`, `zod` · **Read [`ADR 0005`](decisions/0005-runtime-connections.md).**

The page the user configures the product from. It composes C's primitives over E's API and
**contains no credential logic of its own.**

1. **One row per connection** — Anthropic, OpenAI, Typesafe, Linear, Docs — each showing
   status, a masked hint, last check time and last error.
2. **Secret fields are write-only.** A configured secret renders as `••••4f2a` with a
   "Replace" action. There is no reveal affordance, because there is no API that could
   serve one. Never hold a secret in React state longer than the submit that sends it.
3. **"Test connection" per row**, with a visible result. This is the primary debugging
   affordance of the whole POC.
4. **Model pickers are selects over the allowlist.** The user never types a model id.
   Show context window and relative cost so the choice is informed.
5. **Docs connection gets a folder picker** over `listFolders(root)`. Nothing is indexed
   until folders are explicitly chosen. **Show plainly what will and will not be indexed** —
   this is the guard against indexing a personal vault, and it should read like a guard,
   not like a form field.
6. **Threshold controls** for the confidence gate (high/medium/low bands), seeded from H's
   recommendations. Power-user surface; label it as experimental and show the current
   model version the thresholds were tuned against.
7. Accessible: labelled inputs, error text tied to fields, keyboard-complete, no
   colour-only status.

**Tests:** no secret is ever rendered, even when the API is stubbed to return one
(regression test for the mistake this design prevents); test-connection states render;
folder picker cannot select outside the root; keyboard-only completion of the whole page.

**Done when:** a user with an empty store can configure every connection, test each one,
choose folders and a model, and reach a working ambient surface without editing a file.

## Agent J · Export

**Owns:** `src/export/**`, `app/api/export/route.ts` · **Depends on A, C**
**Deps:** `esbuild` · **Read [`ADR 0007`](decisions/0007-exportable-surfaces.md).**

Any surface exports to **one self-contained HTML file** that opens anywhere — no network,
no key, no dino install — and stays interactive for everything that does not need a model.

This is the sharpest test the architecture has. It is only cheap because state is data,
primitives are pure and `fastPath` is `(payload, state) → patches`. If it turns out to be
hard, that is information about the architecture, not about this package — raise it.

**Requirements**

1. **Single file.** Bundle the frozen `SurfaceState`, the provenance map, the patch
   reducer, the primitives, the tokens and the fonts into one `.html`.
2. **Tree-shake to the component types actually present.** Not the whole catalog; the file
   is meant to be sent to a person.
3. **Zero network calls, asserted by test.** No CDN font, no analytics, no image fetch, no
   API. The app loads Inter Variable remotely — the export must **subset and inline** it or
   fall back to a system stack.
4. **`fastPath` interactions work; model-dependent ones are absent, not broken.** A dead
   button that silently does nothing is worse than no button. Anything requiring the
   resolver or composer must not render an affordance at all.
5. **Provenance degrades honestly.** Linear URLs resolve for anyone with access. Local
   vault paths do **not** resolve for a recipient and must render as labelled references,
   never as links that pretend to work.
6. **"As of" is prominent, not a footnote.** An export is frozen while the live surface it
   came from keeps moving; a reader must never mistake it for current.
7. **Disclose before writing.** Show the `ExportManifest` — record count, which sources,
   size — and get confirmation. The system proposes; the user approves.
8. **Budget a few MB.** A surface that cannot fit is carrying more data than a reader can
   use; say so rather than shipping a 40MB file.

**Tests:** export a fixture surface, open it **with the network blocked**, assert it
renders and that a `fastPath` filter and sort still work; assert the file contains **no
credential, no key, and no record outside the surface**; assert no model-dependent
affordance renders; assert the size budget; snapshot the manifest.

**Done when:** a surface exports, opens offline in a clean browser profile, filters and
sorts correctly, traces every value to a source, and states plainly when it was true.

---

# Wave 3 — sequential

## Agent K · Actions and approval

**Owns:** `src/actions/**` · **Depends on F, G**

Implement intent-bubbling end to end. **Widgets propose; they never mutate.** A
`ProposalCard` shows `ActionSpec.summarize(params)` — exactly what will happen, in plain
language — and nothing executes without explicit approval. Rejected proposals are
recorded, not discarded; they are signal.

**Scope is the triage set:** comment · assign · change status · set priority · add label.
These are the verbs a morning review actually produces, each is one reversible operation
with an obvious summary string, and they are what make the cold start's attention queue
actionable in place. **Create and delete are out of scope** — creation is not what this
product is arguing about, and irreversible operations add demo risk for no thesis value.

Every `summarize()` string must read as plain language a person can check at a glance
("Assign DINO-142 to Priya and set priority High"). If a summary needs a legend, the
action is too compound.

**Test the invariant directly:** no path from an `InputEvent` to `execute()` exists that
does not pass through an approval. Write the test that tries to find one.

## Agent L · Tier 3 synthesis and promotion

**Owns:** `src/synthesis/**` · **Depends on K** · **Read [`ADR 0004`](decisions/0004-three-tier-components.md).**

Built last, on K's consent mechanism, so the exception is earned by observed misses rather
than assumed.

1. Triggered **only** by F's `SynthesisNeeded` — that is, low Tier 1 match confidence with
   no strong runner-up. Never by a guess.
2. The generated component **may only import Tier 1 primitives.** Enforce with a static
   import check **before render**. This is what carries accessibility and theming through
   generated code.
3. It must declare a name and a Zod props schema, like any library citizen.
4. It runs **sandboxed and marked `provisional`** until reviewed.
5. **Promotion is an approval**, reusing K's mechanism. On approval it becomes Tier 1 and
   is available to every future turn.
6. Provisional components are **never committed** — `.gitignore` already excludes
   `src/synthesis/provisional/`.

**Tests, and these must fail closed:** a component importing anything outside the primitive
set is rejected before render; a provisional component cannot escape the sandbox without
approval; a promoted component is indistinguishable from a hand-authored Tier 1 entry.

---

## Cross-cutting definition of done

A package is done when **all** of these hold:

- [ ] `npm run typecheck` and `npm run build` pass
- [ ] Tests ship with the package and pass
- [ ] No file outside the owned path set was modified
- [ ] No new dependency was added without being raised
- [ ] No `any`; every `@ts-expect-error` names its reason
- [ ] Fixtures are committed; **no test hits a live API in CI**
- [ ] **No secret appears in a response, a log, a fixture or a commit**
- [ ] A `README.md` in the package explains its contract to the next agent
- [ ] Any deviation from this spec is recorded as an ADR in `Docs/decisions/`

## Invariants every agent must preserve

1. The deterministic core imports no React, no provider SDK, no storage client.
2. Every model output passes a Zod gate before it touches surface state.
3. The model classifies, extracts and arranges. It never decides anything material.
4. Citations resolve against a closed allowlist; unknown source ids are dropped.
5. Model confidence can only suppress. It never promotes.
6. Widgets propose; the user approves — side effects and library growth alike.
7. **Failures degrade visibly. No silent fallbacks, and never an automatic provider
   switch.**
8. **Secrets are write-only through every API. Nothing indexes what the user did not
   explicitly choose.**
9. **Nothing moves under the user's hands.** Live patches wait for interaction to end.
10. **Exports are frozen, self-contained and honest.** No network, no dead affordances, an
    explicit "as of", and every value traceable.
