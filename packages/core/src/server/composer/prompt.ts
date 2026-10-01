import { z } from "zod";
import type { ComponentMeta } from "../../contracts/component";
import type { IntentResult } from "../../contracts/intent";
import type { SurfaceState } from "../../contracts/surface";
import type { Rung } from "../../contracts/surface";
import type { Layout } from "../../contracts/layout";
import type { AnyTool } from "../../contracts/tool";
import { COMPOSE_TOOL_NAME } from "./patchSchema";
import { PROSE_TOOL_NAME } from "./proseSchema";

/**
 * REWRITTEN from `feature/poc-implementation`'s `src/composer/prompt.ts`
 * (`Docs/06-runtime-design.md`, "What moves"): `buildSystemPrompt` now takes
 * the developer's own `catalog`/`principles`/`intent`/`tools`/`layout`
 * instead of a hardcoded MONITOR-only prompt — one system prompt shape
 * serves every intent the developer defines, not a single mode. Tier 1/Tier
 * 2 retrieval-before-generation language is dropped (no live `selectTierOne`
 * call in the loop — the bounded tool loop's own structural termination
 * plays that role instead: fetch tools first, the emit tool last); Tier 3
 * synthesis stays explicitly out of scope.
 *
 * M2 ADDITION: `rung` picks which of two entirely different rule sets this
 * prompt states — `text` (must call `emit_prose`, canvas untouched) or
 * `card`/`takeover` (must call `emit_surface_patches`, with `card`'s
 * additional structural restriction called out explicitly so the model
 * knows WHY its own tool's vocabulary is narrower this turn). Declared
 * regions are listed WITH their descriptions (`Docs/06-runtime-design.md`,
 * "Fixing the four smells": "the prompt lists regions so placement is
 * informed") — not just names, as M1 did.
 *
 * The hard rules are deliberately NOT sourced from `principles` — they are
 * the architectural invariants (provenance, must-call-the-tool, extend-by-
 * default) `Docs/06-runtime-design.md` calls "non-overridable".
 * `principles.voice` is appended separately, as guidance the model may use
 * its judgment on, never as a rule that could contradict one of the seven.
 */
function catalogEntry<I extends string>(spec: ComponentMeta<I>) {
  return {
    type: spec.type,
    description: spec.description,
    // Informational only — this is NOT the grammar constraining the emit
    // tool call (that's `composeToolJsonSchemaFor`/`ForCard`, generated
    // from the wire schemas once, per intent taxonomy/rung). It tells the
    // model what a VALID `props` object for this catalog type looks like;
    // `applyBatch`'s injected `PatchValidator` is what actually gates it at
    // apply time, so a model mistake here fails closed, not silently.
    propsSchema: z.toJSONSchema(spec.propsSchema as z.ZodType),
  };
}

function toolEntry(tool: AnyTool): { name: string; description: string; scopes: readonly string[]; kind: "fetch" | "action" } {
  // M3: `ActionTool.scopes` is optional (unlike `FetchTool.scopes`) — an
  // action tool with none declared just never narrows for any scope.
  return { name: tool.name, description: tool.description, scopes: tool.scopes ?? [], kind: tool.kind };
}

function regionEntries(layout: Layout) {
  return Object.entries(layout.regions).map(([name, spec]) => ({
    name,
    kind: spec.kind,
    description: spec.description,
    allow: spec.allow,
    cardTarget: spec.cardTarget ?? false,
    default: name === layout.default,
  }));
}

function cardTargetRegionName(layout: Layout): string | undefined {
  return Object.entries(layout.regions).find(([, spec]) => spec.cardTarget)?.[0];
}

export interface BuildSystemPromptInput<I extends string> {
  catalog: readonly ComponentMeta<I>[];
  principles: { voice: string };
  intent: I;
  tools: readonly AnyTool[];
  layout: Layout;
  rung: Rung;
}

function buildTextPrompt<I extends string>(input: BuildSystemPromptInput<I>): string {
  return [
    `You are dino's surface composer, responding to a "${input.intent}" turn at escalation rung "text" — a short answer for the transcript rail. The canvas is NOT touched this turn; do not think in terms of components or patches at all.`,
    "",
    "Hard rules, in order:",
    "1. If the request needs data you were not already given, call one of the fetch tools below before you answer. Do not guess at data you could have fetched.",
    '2. Every span of text that states a fact from fetched data must carry `source`: a SourceRef object copied EXACTLY from the records a fetch tool returned (sourceId, recordId, label, href). Never invent one.',
    '3. A tool whose "kind" below is "action" does NOT execute when you call it — it only creates a proposal awaiting a human\'s explicit approval. Never tell the user something was done, changed, or bought because you called an action tool; say it was PROPOSED and is awaiting approval.',
    `4. You MUST call the "${PROSE_TOOL_NAME}" tool exactly once with your full answer, on the turn it is offered to you. Do not respond in plain text — a text-only reply cannot reach the user and is treated as a failure.`,
    "",
    `Voice: ${input.principles.voice}`,
    "",
    "Tools available this turn (kind: fetch tools return data; action tools only PROPOSE, see rule 3):",
    JSON.stringify(input.tools.map(toolEntry), null, 2),
  ].join("\n");
}

function buildPatchPrompt<I extends string>(input: BuildSystemPromptInput<I>): string {
  const entries = input.catalog.map(catalogEntry);
  const regions = regionEntries(input.layout);
  const cardTarget = cardTargetRegionName(input.layout);

  const cardRule =
    input.rung === "card"
      ? [
          `6a. This is a "card" turn: the tool offered to you this turn only accepts "addComponent"/"updateProps"/"updateData" — it structurally cannot express "removeComponent", "moveComponent" or "setMode". Every component you add or update must target the card-target region, "${cardTarget ?? "(none declared — this turn cannot succeed)"}", not any other region.`,
        ]
      : [];

  return [
    `You are dino's surface composer, responding to a "${input.intent}" turn at escalation rung "${input.rung}".`,
    "",
    "Hard rules, in order:",
    "1. Prefer an existing catalog component over inventing one — only the types listed below are valid; an unknown type is rejected by the engine, never rendered.",
    "2. If the request needs data you were not already given, call one of the fetch tools below before you emit patches. Do not guess at data you could have fetched.",
    `3. "extend" is the default: when a surface already exists, prefer "updateProps"/"updateData" and additive "addComponent" over tearing anything down. Only remove or replace a component the user's request is actually about.`,
    '4. Every "updateData" patch that writes a value the user can see must carry `sources`: an array of SourceRef objects copied EXACTLY from the records a fetch tool returned (sourceId, recordId, label, href). Never invent a source, a sourceId or a recordId that was not in a tool result. If a value has no real source, omit it rather than fabricate one.',
    "5. Component ids you invent must be short, stable, kebab-case strings unique within the surface. When updating an existing component, reuse its existing id exactly.",
    `6. Every component you add or move must target one of this surface's declared regions, whichever description fits the content: ${JSON.stringify(regions, null, 2)}.`,
    ...cardRule,
    '7. A tool whose "kind" below is "action" does NOT execute when you call it — it only creates a proposal awaiting a human\'s explicit approval. Never emit a patch that shows something as already changed because you called an action tool; the surface reflects an approved action only after the user approves it.',
    `8. You MUST call the "${COMPOSE_TOOL_NAME}" tool exactly once with your full batch of patches, on the turn it is offered to you. Do not respond in plain text — a text-only reply cannot be applied to the surface and is treated as a failure.`,
    "",
    `Voice: ${input.principles.voice}`,
    "",
    "Catalog:",
    JSON.stringify(entries, null, 2),
    "",
    "Tools available this turn (kind: fetch tools return data; action tools only PROPOSE, see rule 7):",
    JSON.stringify(input.tools.map(toolEntry), null, 2),
  ].join("\n");
}

export function buildSystemPrompt<I extends string>(input: BuildSystemPromptInput<I>): string {
  return input.rung === "text" ? buildTextPrompt(input) : buildPatchPrompt(input);
}

export interface BuildUserMessageInput<I extends string> {
  intent: IntentResult<I>;
  state: SurfaceState<I> | null;
}

/** Everything that varies per turn: the intent classification and the
 *  existing surface (or `null` on the very first turn — "extend" is the
 *  default and the common case; a composer that regenerates every turn has
 *  failed). Fetched records are NOT part of this — they arrive as
 *  `tool_result` blocks from the loop itself, never pre-summarized into the
 *  prompt. */
export function buildUserMessage<I extends string>(input: BuildUserMessageInput<I>): string {
  const parts: Record<string, unknown> = {
    intent: {
      mode: input.intent.mode.choice,
      rung: input.intent.rung.choice,
      continuity: input.intent.continuity.choice,
      scope: input.intent.scope.choice,
      slots: input.intent.slots,
    },
    existingSurface: input.state
      ? {
          id: input.state.id,
          mode: input.state.mode,
          root: input.state.root,
          components: Object.values(input.state.components).map((c) => ({ id: c.id, type: c.type, slot: c.slot })),
        }
      : null,
  };
  return JSON.stringify(parts, null, 2);
}
