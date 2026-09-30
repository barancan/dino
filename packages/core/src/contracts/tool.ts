import { z } from "zod";
import { sourceRefSchema } from "./surface";

/**
 * M0 holds only DataRecord — the unit of grounding that provenance points at.
 *
 * FetchTool / ActionTool / ActionProposal / ToolContext arrive with M1 and M3,
 * discovered by building the composer loop rather than specified here first.
 * Freeze late (ADR 0008).
 */

/**
 * What a fetch tool returns and what a citation resolves against. `sourceId` is
 * the producing tool's name; `kind` is the developer's own vocabulary.
 */
export const dataRecordSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  kind: z.string(),
  title: z.string(),
  updatedAt: z.string(),
  fields: z.record(z.string(), z.unknown()),
  source: sourceRefSchema,
});
export type DataRecord = z.infer<typeof dataRecordSchema>;
