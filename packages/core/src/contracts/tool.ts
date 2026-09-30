import type { z } from "zod";
import { z as zod } from "zod";
import { sourceRefSchema } from "./surface";

/**
 * M0 holds only DataRecord — the unit of grounding that provenance points at.
 *
 * FetchTool / ActionTool / ActionProposal / ToolContext arrive with M1 and M3,
 * discovered by building the composer loop rather than specified here first.
 * Freeze late (ADR 0008). FetchTool/ToolContext/AnyTool below are M1's
 * addition, discovered while building the bounded composer tool loop
 * (`packages/core/src/server/composer/loop.ts`) — ActionTool/ActionProposal
 * are still deferred to M3 (out of scope for this milestone; see
 * `Docs/06-runtime-design.md`, "The tools inversion").
 */

/**
 * What a fetch tool returns and what a citation resolves against. `sourceId` is
 * the producing tool's name; `kind` is the developer's own vocabulary.
 */
export const dataRecordSchema = zod.object({
  id: zod.string(),
  sourceId: zod.string(),
  kind: zod.string(),
  title: zod.string(),
  updatedAt: zod.string(),
  fields: zod.record(zod.string(), zod.unknown()),
  source: sourceRefSchema,
});
export type DataRecord = z.infer<typeof dataRecordSchema>;

/**
 * Passed to every tool `run` call. Empty for M1 — a seam kept for M3's
 * `ActionTool`, which will need it to carry approval/abort context the way
 * `RenderContext` carries `reportInteraction`/`emit` for a rendered
 * component.
 */
export interface ToolContext {
  signal?: AbortSignal;
}

/**
 * A tool the composer's bounded loop may call to fetch grounding data. Its
 * `run` is wired directly to the model loop — unlike the deferred
 * `ActionTool` (M3), whose `run` the composer loop must NEVER call (see the
 * design's "tools inversion": an action tool_use creates a proposal instead,
 * and the only caller of `ActionTool.run` is `dino.proposals.approve(id)`).
 * `scopes` feeds the resolver's scope pre-selection (union of every tool's
 * `scopes`), and narrows — never expands — which fetch tools are offered to
 * the composer for a given turn.
 */
export interface FetchTool<TInput = unknown> {
  readonly name: string;
  readonly kind: "fetch";
  readonly scopes: readonly string[];
  readonly description: string;
  readonly input: z.ZodType<TInput>;
  run(input: TInput, ctx: ToolContext): Promise<{ records: DataRecord[] }>;
}

/**
 * Widens at M3 to `FetchTool | ActionTool`. Kept as its own alias now so
 * `DinoConfig.tools` and the composer loop don't need to change shape when
 * that happens — only this union does.
 */
export type AnyTool<TInput = unknown> = FetchTool<TInput>;
