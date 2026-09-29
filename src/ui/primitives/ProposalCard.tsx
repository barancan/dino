"use client";

import { z } from "zod";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { formatRelativeTime } from "../lib/format";
import { StatusBadge, type Status } from "./shared/StatusBadge";

const proposalStatusSchema = z.enum(["proposed", "approved", "rejected", "executed", "failed"]);

const STATUS_TO_VIZ: Record<z.infer<typeof proposalStatusSchema>, Status> = {
  proposed: "warning",
  approved: "good",
  executed: "good",
  rejected: "critical",
  failed: "critical",
};
const STATUS_LABEL: Record<z.infer<typeof proposalStatusSchema>, string> = {
  proposed: "Awaiting approval",
  approved: "Approved",
  executed: "Done",
  rejected: "Rejected",
  failed: "Failed",
};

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

export interface ProposalCardComponentProps extends ProposalCardProps {
  ctx?: RenderContext;
}

/**
 * The approval affordance's SHELL — K wires the actual execute() call behind
 * `emit("approve"/"reject", ...)`. This component only ever proposes; it holds
 * no path to a mutation itself, per ADR "intent-bubbling: widgets PROPOSE, they
 * never mutate." The fastPath below is a purely optimistic LOCAL status update
 * while K's real executor call is in flight — approval already happened the
 * moment the human clicked; the fastPath does not skip it.
 */
export function ProposalCard({
  id,
  actionId,
  summary,
  proposedAt,
  status,
  detail,
  errorMessage,
  now,
  ctx = noopRenderContext(),
}: ProposalCardComponentProps) {
  const nowDate = now ? new Date(now) : new Date();
  const pending = status === "proposed";

  const respond = (decision: "approved" | "rejected") => {
    ctx.reportInteraction("selecting");
    ctx.emit(decision === "approved" ? "approve" : "reject", { componentId: id, actionId, status: decision });
  };

  return (
    <div className={cx("rounded-card border p-3", pending ? "border-content-primary" : "border-border")}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium">{summary}</p>
        <StatusBadge label={STATUS_LABEL[status]} status={STATUS_TO_VIZ[status]} />
      </div>
      {detail && <p className="mt-1 text-xs text-content-secondary">{detail}</p>}
      {status === "failed" && errorMessage && (
        <p role="alert" className="mt-1 text-xs text-viz-status-critical">
          {errorMessage}
        </p>
      )}
      <p className="mt-1 text-xs text-content-tertiary">Proposed {formatRelativeTime(proposedAt, nowDate)}</p>
      {pending && (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => respond("approved")}
            className="dino-press rounded-pill bg-content-primary px-4 py-1.5 text-sm font-medium text-background"
          >
            Approve
          </button>
          <button
            type="button"
            onClick={() => respond("rejected")}
            className="dino-press rounded-pill border border-border px-4 py-1.5 text-sm font-medium hover:bg-surface-secondary"
          >
            Reject
          </button>
        </div>
      )}
    </div>
  );
}

export const proposalCardSpec: ComponentSpec = {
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
  render: (props, ctx) => <ProposalCard {...proposalCardProps.parse(props)} ctx={ctx} />,
};
