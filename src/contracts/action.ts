import { z } from "zod";

/**
 * Intent-bubbling. Widgets PROPOSE; they never mutate.
 *
 * This is the invariant agent K must make unbreakable: no path from an InputEvent
 * to execute() exists that does not pass through an approval.
 *
 * POC scope is the triage set — comment, assign, change status, set priority,
 * add label. Create and delete are deliberately out: creation is not what this
 * product is arguing about, and irreversible operations add demo risk for no
 * thesis value.
 */
export const actionResultSchema = z.object({
  ok: z.boolean(),
  detail: z.string(),
  recordId: z.string().optional(),
});
export type ActionResult = z.infer<typeof actionResultSchema>;

export const actionProposalSchema = z.object({
  id: z.string(),
  actionId: z.string(),
  params: z.unknown(),
  /** Plain language a person can check at a glance: "Assign DINO-142 to Priya
   *  and set priority High". If a summary needs a legend, the action is too
   *  compound. */
  summary: z.string(),
  status: z.enum(["proposed", "approved", "rejected", "executed", "failed"]),
  proposedAt: z.string(),
});
export type ActionProposal = z.infer<typeof actionProposalSchema>;

/** Behavioural. Rejected proposals are recorded, not discarded — they are signal. */
export interface ActionSpec {
  id: string;
  packId: string;
  description: string;
  paramsSchema: z.ZodType;
  /** Rendered at the approval gate. Exactly what will happen, in plain language. */
  summarize: (params: unknown) => string;
  execute: (params: unknown) => Promise<ActionResult>;
}
