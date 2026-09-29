import { z } from "zod";
import type { ComposeInput } from "@/contracts/provider";
import type { ComponentMeta } from "@/ui/componentMeta";
import { COMPOSE_TOOL_NAME } from "./patchSchema";
import { PROSE_TOOL_NAME } from "./proseSchema";
import type { TierOneSelection } from "./tierOne";

const MAX_RECORDS_IN_PROMPT = 20;

function summarizeRecord(r: ComposeInput["records"][number]) {
  return {
    id: r.id,
    packId: r.packId,
    kind: r.kind,
    title: r.title,
    updatedAt: r.updatedAt,
    source: r.source,
    // A capped, JSON-safe slice of fields — not the whole record. Keeps the
    // prompt bounded the same way buildProjection caps the resolver's state
    // (Docs/01-architecture.md, "State projection"): unrelated content
    // degrades what we're paying for, in a prompt exactly as much as in a
    // classification.
    fields: Object.fromEntries(Object.entries(r.fields).slice(0, 12)),
  };
}

function catalogEntry(spec: ComponentMeta) {
  return {
    type: spec.type,
    description: spec.description,
    // Informational only — this is NOT the grammar constraining the tool
    // call (that's `composeToolJsonSchema`, generated from `patchWireSchema`
    // once, statically). It tells the model what a VALID `props` object for
    // this catalog type looks like; `ComposeInput.validator` is what
    // actually gates it at apply time, so a model mistake here fails closed,
    // not silently.
    propsSchema: z.toJSONSchema(spec.propsSchema as z.ZodType),
  };
}

/**
 * The composer's system prompt: role, the hard rules (Tier 1 first, extend
 * by default, provenance on every write, never invent a source, always call
 * the tool), and the MONITOR-mode catalog. Kept out of `ComposeInput` state
 * dumps — see `buildUserContent` for what varies per request.
 */
export function buildSystemPrompt(catalog: readonly ComponentMeta[]): string {
  const entries = catalog.map(catalogEntry);
  return [
    "You are dino's surface composer for the MONITOR mode (Docs/00-concept.md, Docs/01-architecture.md).",
    "MONITOR tracks the ongoing status or health of something over time: an attention queue, deltas, status rollups.",
    "",
    "Hard rules, in order:",
    "1. Tier 1 first: prefer an existing catalog component below over inventing one. You have no ability to synthesize a new component type in this package — only types listed below are valid; an unknown type is rejected, not rendered.",
    "2. Tier 2 next: configure and arrange the existing primitives via their full prop surface (variants, density, grouping, empty states) rather than asking for something new.",
    "3. `extend` is the default: when a surface already exists, prefer `updateProps`/`updateData` and additive `addComponent` over tearing anything down. Only remove or replace a component the user's request is actually about.",
    "4. Every `updateData` patch that writes a value the user can see must carry `sources`: an array of SourceRef objects copied EXACTLY from the records you were given (packId, recordId, label, href). Never invent a source, a packId or a recordId that isn't in the records list. If a value has no real source, omit it rather than fabricate one — an unsourced write is a bug, not a shortcut.",
    "5. Component ids you invent must be short, stable, kebab-case strings unique within the surface. When updating an existing component, reuse its existing id exactly.",
    `6. You MUST call the "${COMPOSE_TOOL_NAME}" tool exactly once with your full batch of patches. Do not respond in plain text — a text-only reply cannot be applied to the surface and will be treated as a failure.`,
    "7. Jev's closed-vocabulary slot extraction cannot lift free text out of the user's words (it has no generation primitive) — if the request needs an open value (a project name, a person, a date range) that YOU must read from the records or the utterance yourself; do not expect it to already be resolved for you.",
    "",
    "MONITOR catalog:",
    JSON.stringify(entries, null, 2),
  ].join("\n");
}

/**
 * Rung one's system prompt — used instead of `buildSystemPrompt` whenever
 * `ComposeInput.intent.rung.choice === "text"`. No catalog, because no
 * component gets placed; the only job is a grounded, honest sentence.
 */
export function buildProseSystemPrompt(): string {
  return [
    "You are dino's surface composer, answering at rung one (Docs/01-architecture.md, \"the confidence gate\").",
    "Rung one means: a direct prose answer fully satisfies this turn. No interface change — the canvas is not yours to touch here.",
    "",
    "Hard rules, in order:",
    "1. Answer in 1-3 sentences of plain text, grounded only in the records you were given.",
    "2. Every claim that comes from a record must be cited: add its SourceRef (packId, recordId, label, href) to `sources`, copied EXACTLY from the record — never invent a packId or recordId that isn't in the records list. An unknown citation is dropped before it ever reaches the user, so inventing one wastes your own turn.",
    "3. If the records don't answer the question, say so plainly rather than guessing. An honest \"I don't know\" has nothing to cite — leave `sources` empty rather than attach one that doesn't really support the sentence.",
    `4. You MUST call the "${PROSE_TOOL_NAME}" tool exactly once. Do not respond in plain text outside the tool call — a text-only reply cannot be rendered and will be treated as a failure.`,
  ].join("\n");
}

/**
 * Everything that varies per request: the intent, the existing surface (or
 * "none — cold start" for reference; in practice the shell composes MONITOR's
 * cold start deterministically and never calls this package for it — see
 * Docs/composer-shell.md), the retrieved records, and the Tier 1 hint.
 */
export function buildUserContent(input: ComposeInput, tierOne: TierOneSelection | null): string {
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
    tierOneHint: tierOne,
    records: input.records.slice(0, MAX_RECORDS_IN_PROMPT).map(summarizeRecord),
    recordCountTruncated: input.records.length > MAX_RECORDS_IN_PROMPT,
  };
  return JSON.stringify(parts, null, 2);
}
