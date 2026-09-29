# `src/contracts` — the shared type surface

**Frozen after Wave 0.** Every package compiles against this and nothing else
shared. If a contract is genuinely wrong, stop and raise it — a change here
invalidates other agents' work in flight.

## The one convention

**Data contracts get Zod schemas with inferred types. Behavioural contracts stay
TypeScript interfaces.**

Zod earns its place where data crosses a boundary and must be gated: model
output, stored state, API payloads, patches. It cannot meaningfully validate a
function table like `DataAdapter.fetch` or `CredentialStore.readSecret`, and
pretending otherwise produces ceremony rather than safety.

So: `SurfacePatch`, `SurfaceState`, `IntentResult`, `AttentionItem`,
`ConnectionStatus`, `ExportManifest` are schemas. `DataAdapter`, `ComponentSpec`,
`CredentialStore`, `ComposerProvider`, `ActionSpec` are interfaces.

Zod is the single source — derive types with `z.infer`, never hand-maintain a
parallel JSON Schema. The predecessor POC carries two mirrors that can drift.

## Files

| File | Holds |
|---|---|
| `surface.ts` | Modes, rungs, continuity, `SurfaceState`, `SurfacePatch` |
| `intent.ts` | `InputEvent`, `Classification`, `IntentResult`, `IntentFailure`, `StateProjection` |
| `credentials.ts` | `ConnectionId`, `ConnectionStatus`, `CredentialStore` |
| `provider.ts` | Model allowlists, `ProviderSpec`, `ComposeInput`, `ComposeOutcome` |
| `lifecycle.ts` | `PinnedSurface`, `ExternalChange`, `InteractionState`, `ExportManifest` |
| `component.ts` | `RenderContext`, `ManipulationSpec`, `ComponentSpec`, `PatchValidator` |
| `pack.ts` | `DataRecord`, `DataQuery`, `AttentionItem`, `DataAdapter`, `CapabilityPack` |
| `action.ts` | `ActionProposal`, `ActionResult`, `ActionSpec` |

## Things encoded here on purpose

**The model allowlist lives in `provider.ts`**, not in agent E's implementation,
because three packages need the same list: E builds the registry, F shapes
requests per model, H runs the cross-model comparison. Each entry carries the
quirks the composer must not hardcode — `thinking: "adaptive" | "budget_tokens"`
and `forcedToolChoice`, which is `false` for `claude-fable-5-1` where a forced
`tool_choice` returns a 400.

`OPENAI_MODELS` was populated by agent E against OpenAI's live documentation
rather than from memory.

**`thinking` and `forcedToolChoice` are optional on purpose.** They are Anthropic
Messages API concepts. OpenAI uses leveled `reasoning.effort`; a classifier like
Jev has neither. Absence is the honest answer — do not invent a value to fill the
field, because a plausible-looking placeholder is worse than a gap a reader can
see. The composer branches per provider regardless.

**`AttentionItem.rules` has `.min(1)`.** An item with no rule fired has no
business ranking someone's morning.

**`ExportManifest.asOf` is required.** An export is frozen while the surface it
came from keeps moving.

**`IntentFailure` is a value, not an exception.** Failures degrade visibly; there
is no fallback path to another model. See `Docs/decisions/0002-jev-direct.md`.
