import { z } from "zod";
import { modeSchema, sourceRefSchema } from "./surface";
import type { ComponentCatalog } from "./component";
import type { ActionSpec } from "./action";

/**
 * A Capability Pack is a folder plus one registry line — the taxfix-assistant
 * extension seam, widened. That POC built the registry and stopped at
 * `const activeSkill = SKILLS[0]!; // intent routing later`. dino is that TODO,
 * generalized.
 */
export const dataRecordSchema = z.object({
  id: z.string(),
  packId: z.string(),
  /** "issue" | "project" | "cycle" | "comment" | "document" */
  kind: z.string(),
  title: z.string(),
  updatedAt: z.string(),
  fields: z.record(z.string(), z.unknown()),
  source: sourceRefSchema,
});
export type DataRecord = z.infer<typeof dataRecordSchema>;

export const dataQuerySchema = z.object({
  kind: z.string().optional(),
  text: z.string().optional(),
  since: z.string().optional(),
  limit: z.number().int().positive().optional(),
  filters: z.record(z.string(), z.unknown()).optional(),
});
export type DataQuery = z.infer<typeof dataQuerySchema>;

export const modeBindingSchema = z.object({
  mode: modeSchema,
  componentTypes: z.array(z.string()),
});
export type ModeBinding = z.infer<typeof modeBindingSchema>;

/**
 * What ranks the ambient cold start.
 *
 * DETERMINISTIC — no model input, ever (invariant 3). Staleness is computed,
 * never inferred, and that is the whole reason this is allowed to rank someone's
 * morning. Every item carries the rules that fired so the UI can say WHY
 * something surfaced rather than asserting that it matters.
 */
export const attentionRuleSchema = z.enum([
  "assigned",
  "mentioned",
  "review_requested",
  "blocking_others",
  "stale_in_progress",
  "due_soon_no_activity",
  "stale_in_review",
]);
export type AttentionRule = z.infer<typeof attentionRuleSchema>;

export const attentionItemSchema = z.object({
  record: dataRecordSchema,
  /** Every rule that fired, not just the first. */
  rules: z.array(attentionRuleSchema).min(1),
  rank: z.number(),
  /** When the triggering condition began. */
  since: z.string(),
});
export type AttentionItem = z.infer<typeof attentionItemSchema>;

/** Behavioural. Failures surface; they never return an empty array. */
export interface DataAdapter {
  id: string;
  kinds: string[];
  fetch(query: DataQuery): Promise<DataRecord[]>;
  get(id: string): Promise<DataRecord | null>;
}

export interface CapabilityPack {
  id: string;
  adapters: DataAdapter[];
  catalog: ComponentCatalog;
  modes: ModeBinding[];
  /** Proposable intents, each requiring approval. */
  actions: ActionSpec[];
  /** Deterministic. Imports no React, no provider SDK, no storage client. */
  core?: unknown;
}
