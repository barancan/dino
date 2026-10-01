import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ActionTool } from "../contracts/tool";
import { createProposalStore } from "./proposals";

function fakeActionTool(overrides: Partial<ActionTool<{ delta: number }>> = {}): ActionTool<{ delta: number }> {
  return {
    name: "adjust_stock",
    kind: "action",
    scopes: ["pantry"],
    description: "adjust",
    input: z.object({ delta: z.number() }),
    reversible: true,
    summarize: (input) => `Change by ${input.delta}`,
    run: async () => ({ ok: true, detail: "done" }),
    ...overrides,
  };
}

describe("createProposalStore", () => {
  it("get(unknown id) returns undefined; approve/reject(unknown id) return a typed not_found failure, never throw", async () => {
    const store = createProposalStore([]);
    expect(store.get("nope")).toBeUndefined();
    const approveOutcome = await store.approve("nope");
    expect(approveOutcome).toEqual({ ok: false, reason: "not_found", detail: expect.stringContaining("nope") });
    const rejectOutcome = store.reject("nope");
    expect(rejectOutcome).toEqual({ ok: false, reason: "not_found", detail: expect.stringContaining("nope") });
  });

  it("approve(id) calls ActionTool.run exactly once, marks executed, and returns the ActionResult", async () => {
    const tool = fakeActionTool({ run: vi.fn(async () => ({ ok: true, detail: "ok", patches: [{ op: "updateData" as const, path: "/x", value: 1 }] })) });
    const store = createProposalStore([tool]);
    const proposal = store.create(tool, { delta: -1 }, "Change by -1");
    expect(proposal.status).toBe("proposed");
    expect(proposal.reversible).toBe(true);

    const outcome = await store.approve(proposal.id);
    expect(tool.run).toHaveBeenCalledTimes(1);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) throw new Error("expected approve to succeed");
    expect(outcome.proposal.status).toBe("executed");
    expect(outcome.result.patches).toHaveLength(1);
    expect(store.get(proposal.id)?.status).toBe("executed");
  });

  it("a second approve of the same id is a typed already_decided failure — run is NOT called again", async () => {
    const tool = fakeActionTool({ run: vi.fn(async () => ({ ok: true, detail: "ok" })) });
    const store = createProposalStore([tool]);
    const proposal = store.create(tool, { delta: -1 }, "Change by -1");
    await store.approve(proposal.id);
    const second = await store.approve(proposal.id);
    expect(second).toEqual({ ok: false, reason: "already_decided", detail: expect.any(String), proposal: expect.objectContaining({ status: "executed" }) });
    expect(tool.run).toHaveBeenCalledTimes(1);
  });

  it("reject(id) never calls run, and marks the proposal rejected (recorded, not discarded)", async () => {
    const tool = fakeActionTool({ run: vi.fn(async () => ({ ok: true, detail: "ok" })) });
    const store = createProposalStore([tool]);
    const proposal = store.create(tool, { delta: -1 }, "Change by -1");
    const outcome = store.reject(proposal.id);
    expect(outcome).toEqual({ ok: true, proposal: expect.objectContaining({ status: "rejected" }) });
    expect(tool.run).not.toHaveBeenCalled();
    expect(store.get(proposal.id)?.status).toBe("rejected");
  });

  it("a run that throws is a typed failure, never a throw past approve()", async () => {
    const tool = fakeActionTool({ run: vi.fn(async () => { throw new Error("boom"); }) });
    const store = createProposalStore([tool]);
    const proposal = store.create(tool, { delta: -1 }, "Change by -1");
    const outcome = await store.approve(proposal.id);
    expect(outcome).toEqual({ ok: false, reason: "run_failed", detail: "boom", proposal: expect.objectContaining({ status: "failed" }) });
  });

  it("a run that resolves ok:false is a typed run_failed, not a throw", async () => {
    const tool = fakeActionTool({ run: vi.fn(async () => ({ ok: false, detail: "no such item" })) });
    const store = createProposalStore([tool]);
    const proposal = store.create(tool, { delta: -1 }, "Change by -1");
    const outcome = await store.approve(proposal.id);
    expect(outcome).toEqual({ ok: false, reason: "run_failed", detail: "no such item", proposal: expect.objectContaining({ status: "failed" }) });
  });
});
