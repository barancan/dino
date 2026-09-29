import { z } from "zod";
import type { SourceRef } from "@/contracts/surface";
import type { DataRecord } from "@/contracts/pack";
import { sourceRefWireSchema, fromWireSourceRef, type SourceRefWire } from "./patchSchema";

/**
 * Rung one: "just a sentence," no canvas change. Added after the MONITOR
 * slice found this unexpressible — see `src/contracts/provider.ts`'s
 * `ComposeOutcome`, `"prose"` variant, and Docs/composer-shell.md for the
 * original gap. This is the tool the model calls instead of
 * `emit_surface_patches` when `ComposeInput.intent.rung.choice === "text"`.
 *
 * `strict: true` needs the same nullable-instead-of-optional treatment as
 * the patch tool (`patchSchema.ts`) — `sources` is always present, an empty
 * array for "nothing to cite," never omitted.
 */
export const proseToolInputSchema = z.object({
  text: z.string().min(1),
  sources: z.array(sourceRefWireSchema),
});
export type ProseToolInput = z.infer<typeof proseToolInputSchema>;

export const PROSE_TOOL_NAME = "emit_prose_answer";

export const proseToolJsonSchema: Record<string, unknown> = z.toJSONSchema(proseToolInputSchema) as Record<string, unknown>;

/**
 * Citations resolve against a closed allowlist (invariant 4): a `SourceRef`
 * the model claims must match a real record it was actually given —
 * `packId` AND `recordId` both — or it is DROPPED, never rendered. An
 * unknown source id being silently accepted would make hallucinated
 * provenance possible by construction, which is exactly what invariant 4
 * rules out. Dropping is per-citation, not per-answer: one fabricated
 * citation among three real ones loses only itself.
 */
function filterKnownSources(sources: readonly SourceRefWire[], records: readonly DataRecord[]): SourceRef[] {
  const known = new Set(records.map((r) => `${r.packId}:${r.id}`));
  return sources.filter((s) => known.has(`${s.packId}:${s.recordId}`)).map(fromWireSourceRef);
}

/** Parses and validates a raw tool-call JSON object into the actual
 *  `ComposeOutcome`'s `"prose"` payload, filtering citations against
 *  `records`. Throws (a Zod error) on a malformed tool call — the caller
 *  wraps that into a `ComposerProviderError`, same discipline as the patch
 *  tool's `PatchStreamScanner.finalize()`. */
export function toProseOutcome(rawJson: unknown, records: readonly DataRecord[]): { text: string; sources: SourceRef[] } {
  const parsed = proseToolInputSchema.parse(rawJson);
  return { text: parsed.text, sources: filterKnownSources(parsed.sources, records) };
}
