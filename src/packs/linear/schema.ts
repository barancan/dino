import { z } from "zod";

/**
 * Shapes for data crossing the Linear API boundary. Per src/contracts/README.md's
 * convention, data that crosses a boundary and must be gated gets a Zod schema —
 * this is exactly that: an external API payload, normalized once at the gateway
 * so the rest of the pack (mapping, attention, change detection) works against a
 * shape we control rather than `@linear/sdk`'s class instances.
 */

export const linearUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().optional(),
});
export type LinearUser = z.infer<typeof linearUserSchema>;

export const linearWorkflowStateTypeSchema = z.enum([
  "triage",
  "backlog",
  "unstarted",
  "started",
  "completed",
  "canceled",
]);
export type LinearWorkflowStateType = z.infer<typeof linearWorkflowStateTypeSchema>;

export const linearStateSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: linearWorkflowStateTypeSchema,
});
export type LinearState = z.infer<typeof linearStateSchema>;

export const linearTeamRefSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
});
export type LinearTeamRef = z.infer<typeof linearTeamRefSchema>;

export const linearLabelSchema = z.object({ id: z.string(), name: z.string() });
export type LinearLabel = z.infer<typeof linearLabelSchema>;

export const linearProjectRefSchema = z.object({ id: z.string(), name: z.string() });
export type LinearProjectRef = z.infer<typeof linearProjectRefSchema>;

export const linearCycleRefSchema = z.object({
  id: z.string(),
  number: z.number(),
  name: z.string().optional(),
});
export type LinearCycleRef = z.infer<typeof linearCycleRefSchema>;

/** One span from `issue.stateHistory()` — the "Include status-history where the
 * API exposes it" requirement. Powers computed staleness and INVESTIGATE. */
export const linearStateSpanSchema = z.object({
  stateId: z.string(),
  stateName: z.string(),
  stateType: linearWorkflowStateTypeSchema,
  startedAt: z.string(),
  endedAt: z.string().nullable(),
});
export type LinearStateSpan = z.infer<typeof linearStateSpanSchema>;

export const linearIssueRelationTypeSchema = z.enum(["blocks", "duplicate", "related"]);
export type LinearIssueRelationType = z.infer<typeof linearIssueRelationTypeSchema>;

export const linearIssueRelationSchema = z.object({
  type: linearIssueRelationTypeSchema,
  relatedIssueId: z.string(),
});
export type LinearIssueRelation = z.infer<typeof linearIssueRelationSchema>;

export const linearIssueSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  description: z.string().optional(),
  url: z.string(),
  priority: z.number(),
  priorityLabel: z.string(),
  state: linearStateSchema,
  assignee: linearUserSchema.nullable(),
  creator: linearUserSchema.nullable(),
  team: linearTeamRefSchema,
  project: linearProjectRefSchema.nullable(),
  cycle: linearCycleRefSchema.nullable(),
  labels: z.array(linearLabelSchema),
  dueDate: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  canceledAt: z.string().nullable(),
  /** Outgoing relations, e.g. this issue blocks/duplicates/relates-to another. */
  relations: z.array(linearIssueRelationSchema),
  subscriberIds: z.array(z.string()),
  stateHistory: z.array(linearStateSpanSchema),
});
export type LinearIssue = z.infer<typeof linearIssueSchema>;

export const linearCommentSchema = z.object({
  id: z.string(),
  issueId: z.string(),
  body: z.string(),
  author: linearUserSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  url: z.string(),
  /**
   * User ids @-mentioned in the comment body. Extracted from the ProseMirror
   * `bodyData` mention nodes at the gateway boundary — see gateway.ts for the
   * extraction and its documented uncertainty (no live workspace to verify
   * against).
   */
  mentionedUserIds: z.array(z.string()),
});
export type LinearComment = z.infer<typeof linearCommentSchema>;

export const linearProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  state: z.string(),
  url: z.string(),
  targetDate: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  leadId: z.string().nullable(),
});
export type LinearProject = z.infer<typeof linearProjectSchema>;

export const linearCycleSchema = z.object({
  id: z.string(),
  number: z.number(),
  name: z.string().optional(),
  teamId: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  url: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type LinearCycle = z.infer<typeof linearCycleSchema>;
