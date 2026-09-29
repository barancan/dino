# `src/composer` — the surface composer (Agent F, MONITOR only)

Built as part of the ADR 0008 vertical slice: resolver → composer → shell →
rendered surface, one package, `MONITOR` end to end. See
[`Docs/composer-shell.md`](../../Docs/composer-shell.md) for what the
composer/shell boundary turned out to be and what surprised us building it.

## What this package does

Given a resolved `IntentResult` (never raw user text — see below), the
existing `SurfaceState` (or `null` on cold start — though in practice this
package is never called for MONITOR's cold start; the shell builds that
deterministically, see the shell's README), and already-retrieved
`DataRecord[]`, produce a `SurfacePatch[]` batch that amends the surface.
Nothing else. It does not fetch, does not decide anything material
(invariant 3), and never mutates state directly — every patch it emits
passes through the shell's `PatchValidator`-gated `applyBatch` before it
touches anything real.

## Entry points

- `createComposerProvider(id, deps)` — the provider registry
  (`registry.ts`). `id: "anthropic"` returns a real implementation; `id:
  "openai"` returns a typed `ComposerProviderError` (see "What I didn't
  build" below).
- `createAnthropicComposer(deps)` (`anthropicComposer.ts`) — the real thing.
  `fetch`-based against the Anthropic Messages API (`ai`/`@ai-sdk/anthropic`
  are not installed in this worktree — see below), implementing every
  allowlist-wide constraint in `Docs/04-implementation-spec.md`'s Agent F
  section: `tool_choice: "auto"` always (never forced — a 400 on
  `claude-fable-5-1`), `strict: true` at the top level of the tool
  definition, `thinking` resolved per model (`thinking.ts`), streaming, no
  assistant prefill.
- `createCatalogValidator(catalog)` (`validator.ts`) — adapts a
  `PropsSchemaLookup` (a minimal `get(type).propsSchema` shape, satisfied
  structurally by both `@/ui`'s real, client-side `catalog` and
  `@/ui/catalogMeta`'s server-safe `catalogMeta`) into the `PatchValidator`
  the surface engine and `ComposeInput.validator` both expect.
- **Use `@/ui/catalogMeta`, not `@/ui`'s real `catalog`, from anything that
  runs inside a Next.js Route Handler.** See that module's doc comment for
  the verified Turbopack constraint that forced this split — it is not a
  style choice. (This used to be a hand-mirrored `monitorCatalogMeta.ts`
  living in this package; deleted once the metadata/render split in `@/ui`
  made a mirror unnecessary — see `Docs/composer-shell.md`.)

## The tool schema (`patchSchema.ts`)

The model emits exactly one tool call, `emit_surface_patches`, whose input
is `{ patches: PatchWire[] }` — `PatchWire` mirrors `SurfacePatch`
(`src/contracts/surface.ts`) field-for-field with every optional field made
`.nullable()` instead of `.optional()`. That is not a style choice either:
`strict: true` tool definitions require `additionalProperties: false` with
**every** property in `required`, which only typechecks against a fixed key
set if nothing is actually optional — a model asked to omit a key under
that grammar can't, one asked to write `null` can. `toSurfacePatch` is the
one place that reintroduces `undefined`/absence for the real contract type.
`z.toJSONSchema(composeToolInputSchema)` generates the tool's `input_schema`
— Zod remains the single schema source, per the Wave 0 convention.

## Streaming (`incrementalPatches.ts`, `sse.ts`)

Anthropic's SSE stream delivers the tool call's arguments as accumulating
`input_json_delta` text chunks. `PatchStreamScanner` scans that text for
complete top-level array elements as they close and yields each one
immediately — "stream the skeleton from partial tool arguments" (Agent F
requirement 8) made concrete: the shell can apply and render the first
patch while later ones are still arriving. **These progressive yields are
NOT individually validated** — they're a best-effort preview. The stream's
final yield comes from `scanner.finalize()`, which re-parses the whole
accumulated buffer and is fully schema- and catalog-validated
(`validateFinal`); only that outcome is authoritative and should be
committed to history. See `app/api/compose/route.ts`'s `ComposeFrame.final`
field, which is how this distinction crosses the wire.

## Rung one (`proseSchema.ts`)

When `input.intent.rung.choice === "text"`, the composer offers ONLY a
second tool, `emit_prose_answer` (`{ text: string; sources: SourceRef[] }`)
— never `emit_surface_patches`. That's structural, not a prompt suggestion:
the patch tool is never in the request, so a rung-one turn cannot come back
with patches. `toProseOutcome` filters `sources` against the closed
allowlist of records the composer was actually given (invariant 4) — a
citation naming a `packId`/`recordId` that isn't a real record is dropped,
not rendered, per-citation rather than failing the whole answer. This is
what `ComposeOutcome`'s `"prose"` variant renders in the shell's transcript
rail (never the canvas) — see `Docs/composer-shell.md` for how this gap was
found and closed.

## What I didn't build

- **No OpenAI implementation.** `ai`/`@ai-sdk/openai` are not installed
  (task scope: install nothing), and a from-scratch `fetch`-based
  implementation mirroring `anthropicComposer.ts`'s shape was out of scope
  for a MONITOR-only slice with no live keys to test against either way.
  `createComposerProvider("openai", ...)` returns a `ComposerProvider` whose
  `compose()` throws a `ComposerProviderError` naming exactly this, pointing
  at `anthropicComposer.ts` as the reference shape to mirror (leveled
  `reasoning.effort` instead of `thinking`, per `OPENAI_MODELS`'s notes in
  `src/contracts/provider.ts`).
- **No Tier 3.** Out of scope per the contract (`ComposeOutcome`'s
  `"synthesis_needed"` variant) — Agent L consumes it later.
- **No word-by-word streaming for prose.** Unlike patches (which stream a
  progressive skeleton via `PatchStreamScanner`), the prose tool's
  `input_json_delta` chunks are just buffered and parsed once at the end —
  there's nothing meaningful to render from a partial JSON string
  mid-stream. A real word-by-word rendering (the design doc's own "motion"
  note) would need the model to stream `text` as a bare string outside a
  tool call, which conflicts with `strict: true` tool-only structured
  output; a deliberate, documented scope cut.

## Tests

Every test in this package runs against a fake `fetchImpl` (`vi.fn`) or a
hand-built SSE byte stream — nothing hits a live API, matching every other
package in this repo. `anthropicComposer.test.ts`'s
`describe.each(ANTHROPIC_MODELS)` block is the "a test per allowlisted
model" requirement: it asserts the actual request body sent for every
model in the allowlist never forces `tool_choice` and resolves `thinking`
correctly. `src/ui/catalogMeta.test.ts` is what replaced the old
`monitorCatalogMeta.test.ts` drift guard — see `Docs/composer-shell.md`.
