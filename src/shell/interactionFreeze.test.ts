import { describe, expect, it } from "vitest";
import { createFreezeQueue, reportInteraction, submitExternalBatch } from "./interactionFreeze";

const patchA = [{ op: "setMode", mode: "MONITOR" } as const];
const patchB = [{ op: "setMode", mode: "LOCATE" } as const];

describe("interactionFreeze", () => {
  it("applies immediately while idle", () => {
    const q = createFreezeQueue();
    const { applyNow } = submitExternalBatch(q, patchA);
    expect(applyNow).toBe(true);
  });

  it("queues while non-idle and drains, in order, on release — the P0 guarantee", () => {
    let q = createFreezeQueue();
    q = reportInteraction(q, "hovering").queue;

    const first = submitExternalBatch(q, patchA);
    expect(first.applyNow).toBe(false);
    q = first.queue;

    const second = submitExternalBatch(q, patchB);
    expect(second.applyNow).toBe(false);
    q = second.queue;

    expect(q.pending).toEqual([patchA, patchB]);

    const released = reportInteraction(q, "idle");
    expect(released.drained).toEqual([patchA, patchB]);
    expect(released.queue.pending).toEqual([]);
    expect(released.queue.interaction).toBe("idle");
  });

  it("queues across mid-hover, mid-selecting and mid-drag alike — any non-idle state holds", () => {
    for (const state of ["hovering", "selecting", "manipulating"] as const) {
      let q = createFreezeQueue();
      q = reportInteraction(q, state).queue;
      const { applyNow, queue } = submitExternalBatch(q, patchA);
      expect(applyNow).toBe(false);
      expect(queue.pending).toEqual([patchA]);
    }
  });

  it("moving between two non-idle states does not drain", () => {
    let q = createFreezeQueue();
    q = reportInteraction(q, "hovering").queue;
    q = submitExternalBatch(q, patchA).queue;
    const transition = reportInteraction(q, "selecting");
    expect(transition.drained).toEqual([]);
    expect(transition.queue.pending).toEqual([patchA]);
  });

  it("idle -> idle is a no-op, not a spurious drain", () => {
    const q = createFreezeQueue();
    const result = reportInteraction(q, "idle");
    expect(result.drained).toEqual([]);
  });
});
