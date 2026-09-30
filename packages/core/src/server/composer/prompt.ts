import { z } from "zod";
import type { ComponentMeta } from "../../contracts/component";
import type { IntentResult } from "../../contracts/intent";
import type { SurfaceState } from "../../contracts/surface";
import type { AnyTool } from "../../contracts/tool";
import { COMPOSE_TOOL_NAME } from "./patchSchema";

/**
 * REWRITTEN from `feature/poc-implementation`'s `src/composer/prompt.ts`
 * (`Docs/06-runtime-design.md`, "What moves"): `buildSystemPrompt` now takes
 * the developer's own `catalog`/`principles`/`intent`/`tools`/`regions`
 * instead of a hardcoded MONITOR-only prompt — one system prompt shape
 * serves every intent the developer defines, not a single mode. Tier 1/Tier
 * 2 retrieval-before-generation language is dropped (no live `selectTierOne`
 * call in M1's loop — the bounded tool loop's own structural termination
 * plays that role instead: fetch tools first, the emit tool last); Tier 3
 * synthesis stays explicitly out of scope.
 *
 * The seven hard rules are deliberately NOT sourced from `principles` —
 * they are the architectural invariants (provenance, must-call-the-tool,
 * extend-by-default) `Docs/06-runtime-design.md` calls "non-overridable".
 * `principles.voice` is appended separately, as guidance the model may use
 * its judgment on, never as a rule that could contradict one of the seven.
 */
function catalogEntry<I extends string>(spec: ComponentMeta<I>) {
  return {
    type: spec.type,
    description: spec.description,
    // Informational only — this is NOT the grammar constraining the emit
    // tool call (that's `composeToolJsonSchemaFor`, generated from
    // `patchWireSchemaFor` once, per intent taxonomy). It tells the model
    // what a VALID `props` object for this catalog type looks like;
    // `applyBatch`'s injected `PatchValidator` is what actually gates it at
    // apply time, so a model mistake here fails closed, not silently.
    propsSchema: z.toJSONSchema(spec.propsSchema as z.ZodType),
  };
}

function toolEntry(tool: AnyTool): { name: string; description: string; scopes: readonly string[] } {
  return { name: tool.name, description: tool.description, scopes: tool.scopes };
}

export interface BuildSystemPromptInput<I extends string> {
  catalog: readonly ComponentMeta<I>[];
  principles: { voice: string };
  intent: I;
  tools: readonly AnyTool[];
  regions: readonly string[];
}

export function buildSystemPrompt<I extends string>(input: BuildSystemPromptInput<I>): string {
  const entries = input.catalog.map(catalogEntry);
  return [
    `You are dino's surface composer, responding to a "${input.intent}" turn.`,
    "",
    "Hard rules, in order:",
    "1. Prefer an existing catalog component over inventing one — only the types listed below are valid; an unknown type is rejected by the engine, never rendered.",
    "2. If the request needs data you were not already given, call one of the fetch tools below before you emit patches. Do not guess at data you could have fetched.",
    `3. "extend" is the default: when a surface already exists, prefer "updateProps"/"updateData" and additive "addComponent" over tearing anything down. Only remove or replace a component the user's request is actually about.`,
    '4. Every "updateData" patch that writes a value the user can see must carry `sources`: an array of SourceRef objects copied EXACTLY from the records a fetch tool returned (sourceId, recordId, label, href). Never invent a source, a sourceId or a recordId that was not in a tool result. If a value has no real source, omit it rather than fabricate one.',
    "5. Component ids you invent must be short, stable, kebab-case strings unique within the surface. When updating an existing component, reuse its existing id exactly.",
    `6. Every component you add or move must target one of this surface's declared regions: ${input.regions.join(", ")}.`,
    `7. You MUST call the "${COMPOSE_TOOL_NAME}" tool exactly once with your full batch of patches, on the turn it is offered to you. Do not respond in plain text — a text-only reply cannot be applied to the surface and is treated as a failure.`,
    "",
    `Voice: ${input.principles.voice}`,
    "",
    "Catalog:",
    JSON.stringify(entries, null, 2),
    "",
    "Fetch tools available this turn:",
    JSON.stringify(input.tools.map(toolEntry), null, 2),
  ].join("\n");
}

export interface BuildUserMessageInput<I extends string> {
  intent: IntentResult<I>;
  state: SurfaceState<I> | null;
}

/** Everything that varies per turn: the intent classification and the
 *  existing surface (or `null` on cold start — "extend" is the default and
 *  the common case; a composer that regenerates every turn has failed).
 *  Fetched records are NOT part of this — they arrive as `tool_result`
 *  blocks from the loop itself, never pre-summarized into the prompt. */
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
