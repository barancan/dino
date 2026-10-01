"use client";

import { z } from "zod";
import { cx } from "../lib/cx";

/**
 * Starter primitive, lifted from `feature/poc-implementation`'s
 * `src/ui/primitives/ProposalCard.tsx` + `.meta.ts`
 * (`git show feature/poc-implementation:src/ui/primitives/ProposalCard.tsx`),
 * per `Docs/06-runtime-design.md`'s M3 row. Field names follow THIS
 * milestone's `ActionProposal` (`actionId` -> `actionName`), not the POC's.
 *
 * Unlike `RecordList`/`Prose`/`MetricTile`, this is NOT a catalog
 * component — it takes plain `onApprove`/`onReject` callbacks, not a
 * `RenderContext`. `ActionProposal`s arrive over `TurnFrame`'s
 * `"proposal"` kind and the `"prose"` frame's `proposals[]`, never as a
 * `SurfacePatch` the composer placed (`Docs/06-runtime-design.md`, "The
 * tools inversion") — there is no `componentId` in the live surface for a
 * `ManipulationSpec`/`ctx.emit` round trip to target. `DinoComposer` wires
 * the callbacks straight to `useDino().approve`/`reject` — THE caller of
 * `dino.proposals.approve`, itself the only caller of `ActionTool.run`
 * anywhere in the runtime. This component holds no path to a mutation
 * itself.
 *
 * **Plain CSS, not Tailwind utilities** — same no-Tailwind discipline as
 * every other starter primitive (`Docs/06-runtime-design.md`, "Fixing the
 * four smells").
 */
export const proposalCardProps = z.object({
  id: z.string(),
  actionName: z.string(),
  /** Plain language a person can check at a glance — same contract as
   *  `ActionTool.summarize`'s return value. If it needs a legend, the
   *  action is too compound. */
  summary: z.string(),
  proposedAt: z.string(),
  status: z.enum(["proposed", "approved", "rejected", "executed", "failed"]),
  /** `ActionTool.reversible`, carried onto the `ActionProposal` at creation
   *  time (`server/proposals.ts`). */
  reversible: z.boolean(),
  /** Set when `status === "failed"` and the server's `ActionResult.detail`
   *  (or the approve outcome's own `detail`) explains why. */
  detail: z.string().optional(),
  now: z.string().optional(),
});
export type ProposalCardProps = z.infer<typeof proposalCardProps>;

export interface ProposalCardComponentProps extends ProposalCardProps {
  onApprove?: () => void;
  onReject?: () => void;
}

const STATUS_LABEL: Record<ProposalCardProps["status"], string> = {
  proposed: "Awaiting approval",
  approved: "Approved",
  executed: "Done",
  rejected: "Rejected",
  failed: "Failed",
};

function formatRelative(iso: string, now: Date): string {
  const then = new Date(iso).getTime();
  const diffMs = now.getTime() - then;
  const diffSec = Math.round(diffMs / 1000);
  if (diffSec < 5) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  return `${diffHr}h ago`;
}

export function ProposalCard({
  actionName,
  summary,
  proposedAt,
  status,
  reversible,
  detail,
  now,
  onApprove,
  onReject,
}: ProposalCardComponentProps) {
  const nowDate = now ? new Date(now) : new Date();
  const pending = status === "proposed";

  return (
    <div className={cx("dino-proposal-card", pending && "dino-proposal-card-pending", status === "failed" && "dino-proposal-card-failed")}>
      <div className="dino-proposal-card-header">
        <p className="dino-proposal-card-summary">{summary}</p>
        <span className={cx("dino-proposal-card-status", `dino-proposal-card-status-${status}`)}>{STATUS_LABEL[status]}</span>
      </div>
      <p className="dino-proposal-card-meta">
        {actionName} · {reversible ? "reversible" : "not reversible"} · {formatRelative(proposedAt, nowDate)}
      </p>
      {status === "failed" && detail && (
        <p role="alert" className="dino-proposal-card-detail">
          {detail}
        </p>
      )}
      {pending && (
        <div className="dino-proposal-card-actions">
          <button type="button" className="dino-proposal-card-approve" onClick={onApprove}>
            Approve
          </button>
          <button type="button" className="dino-proposal-card-reject" onClick={onReject}>
            Reject
          </button>
        </div>
      )}
    </div>
  );
}
