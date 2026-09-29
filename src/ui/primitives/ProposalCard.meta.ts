import { z } from "zod";
import type { ComponentMeta } from "../componentMeta";

const proposalStatusSchema = z.enum(["proposed", "approved", "rejected", "executed", "failed"]);

export const proposalCardProps = z.object({
  id: z.string(),
  actionId: z.string(),
  /** Plain language a person can check at a glance — same contract as
   *  ActionProposal.summary. If it needs a legend, the action is too compound. */
  summary: z.string(),
  proposedAt: z.string(),
  status: proposalStatusSchema,
  /** Optional plain-language parameter breakdown, shown collapsed. */
  detail: z.string().optional(),
  errorMessage: z.string().optional(),
  now: z.string().optional(),
});
export type ProposalCardProps = z.infer<typeof proposalCardProps>;

export const proposalCardMeta: ComponentMeta = {
  type: "ProposalCard",
  tier: 1,
  description:
    "The approval gate: a plain-language summary of one proposed action with " +
    "Approve/Reject controls and a terminal status once decided. Renders in EVERY " +
    "mode wherever an action is proposed — this is the one consent primitive the " +
    "whole system routes through, so it never appears without an explicit human " +
    "decision required. A rejected proposal stays visible, recorded, not discarded.",
  modes: ["LOCATE", "MONITOR", "INVESTIGATE", "COMPARE", "SYNTHESIZE", "DRAFT"],
  propsSchema: proposalCardProps,
  manipulations: [
    {
      action: "approve",
      payloadSchema: z.object({ componentId: z.string(), actionId: z.string(), status: z.literal("approved") }),
      describe: (payload) => `Approve: ${(payload as { actionId: string }).actionId}`,
      fastPath: (payload) => {
        const { componentId } = payload as { componentId: string };
        return [{ op: "updateProps", id: componentId, props: { status: "approved" } }];
      },
    },
    {
      action: "reject",
      payloadSchema: z.object({ componentId: z.string(), actionId: z.string(), status: z.literal("rejected") }),
      describe: (payload) => `Reject: ${(payload as { actionId: string }).actionId}`,
      fastPath: (payload) => {
        const { componentId } = payload as { componentId: string };
        return [{ op: "updateProps", id: componentId, props: { status: "rejected" } }];
      },
    },
  ],
};
