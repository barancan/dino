import type { ActionProposal, ActionTool, AnyTool, ApproveOutcome, RejectOutcome } from "../contracts/tool";

/**
 * In-memory default — the milestone's explicit scope ("a persistent
 * `ProposalStore`" is out of scope, `Docs/06-runtime-design.md`'s M3 row).
 * Params never round-trip through the browser: a proposal's `params` are
 * created here, server-side, from the model's own `tool_use.input`, and
 * read back here on approve — the client only ever sees `id`/`summary`/
 * `status`/`proposedAt` (`ActionProposal`'s shape, all of which is safe to
 * show).
 *
 * `approve` is the ONLY function in this package that calls
 * `ActionTool.run` (`Docs/08-actions-and-freeze.md` has the full
 * structural argument). It is reached only through `dino.proposals.approve`
 * (`server/dino.ts`), itself reached only through an explicit
 * `POST /proposals/:id/approve` — never from the composer's tool loop.
 */
export interface ProposalStore {
  /** Called ONLY by the composer loop, the moment it sees an action
   *  `tool_use` block (`server/composer/loop.ts`). */
  create(tool: ActionTool, params: unknown, summary: string): ActionProposal;
  get(id: string): ActionProposal | undefined;
  approve(id: string): Promise<ApproveOutcome>;
  reject(id: string): RejectOutcome;
}

let counter = 0;
function nextId(): string {
  counter += 1;
  return `prop_${Date.now().toString(36)}_${counter}`;
}

export function createProposalStore(tools: readonly AnyTool[]): ProposalStore {
  const byId = new Map<string, ActionProposal>();

  function create(tool: ActionTool, params: unknown, summary: string): ActionProposal {
    const proposal: ActionProposal = {
      id: nextId(),
      actionName: tool.name,
      params,
      summary,
      status: "proposed",
      proposedAt: new Date().toISOString(),
      reversible: tool.reversible ?? false,
    };
    byId.set(proposal.id, proposal);
    return proposal;
  }

  function get(id: string): ActionProposal | undefined {
    return byId.get(id);
  }

  async function approve(id: string): Promise<ApproveOutcome> {
    const proposal = byId.get(id);
    if (!proposal) {
      return { ok: false, reason: "not_found", detail: `no proposal with id "${id}"` };
    }
    if (proposal.status !== "proposed") {
      // Failures are values: a second approve of the same id, never a
      // throw, never a re-run (Docs/decisions/0002-jev-direct.md's
      // discipline applied here too).
      return { ok: false, reason: "already_decided", detail: `proposal "${id}" is already "${proposal.status}"`, proposal };
    }

    const tool = tools.find((t): t is ActionTool => t.kind === "action" && t.name === proposal.actionName);
    if (!tool) {
      const failed: ActionProposal = { ...proposal, status: "failed" };
      byId.set(id, failed);
      return { ok: false, reason: "run_failed", detail: `no action tool named "${proposal.actionName}" is configured`, proposal: failed };
    }

    try {
      // THE call this whole module exists to be the only caller of.
      const result = await tool.run(proposal.params, {});
      const decided: ActionProposal = { ...proposal, status: result.ok ? "executed" : "failed" };
      byId.set(id, decided);
      return result.ok ? { ok: true, proposal: decided, result } : { ok: false, reason: "run_failed", detail: result.detail, proposal: decided };
    } catch (err) {
      const failed: ActionProposal = { ...proposal, status: "failed" };
      byId.set(id, failed);
      const detail = err instanceof Error ? err.message : String(err);
      return { ok: false, reason: "run_failed", detail, proposal: failed };
    }
  }

  function reject(id: string): RejectOutcome {
    const proposal = byId.get(id);
    if (!proposal) {
      return { ok: false, reason: "not_found", detail: `no proposal with id "${id}"` };
    }
    if (proposal.status !== "proposed") {
      return { ok: false, reason: "already_decided", detail: `proposal "${id}" is already "${proposal.status}"` };
    }
    // Rejected proposals are RECORDED, not discarded — they are signal.
    const rejected: ActionProposal = { ...proposal, status: "rejected" };
    byId.set(id, rejected);
    return { ok: true, proposal: rejected };
  }

  return { create, get, approve, reject };
}
