"use client";

import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { formatRelativeTime } from "../lib/format";
import { StatusBadge, type Status } from "./shared/StatusBadge";
import { proposalCardMeta, proposalCardProps, type ProposalCardProps } from "./ProposalCard.meta";

export { proposalCardProps, proposalCardMeta, type ProposalCardProps } from "./ProposalCard.meta";

const STATUS_TO_VIZ: Record<ProposalCardProps["status"], Status> = {
  proposed: "warning",
  approved: "good",
  executed: "good",
  rejected: "critical",
  failed: "critical",
};
const STATUS_LABEL: Record<ProposalCardProps["status"], string> = {
  proposed: "Awaiting approval",
  approved: "Approved",
  executed: "Done",
  rejected: "Rejected",
  failed: "Failed",
};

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
  ...proposalCardMeta,
  render: (props, ctx) => <ProposalCard {...proposalCardProps.parse(props)} ctx={ctx} />,
};
