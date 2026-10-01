import { describe, expect, it } from "vitest";
import type { SurfacePatch, TurnFrame } from "@dino/core";
import { classifyPatchesTier, classifyTurnTier, tierSplit } from "./tiering";

type I = "FIND";

function patchesFrame(patches: SurfacePatch<I>[]): TurnFrame<I> {
  return { kind: "patches", patches };
}

describe("classifyPatchesTier", () => {
  it("addComponent is T1 (match)", () => {
    const patches: SurfacePatch<I>[] = [
      { op: "addComponent", id: "a", component: { id: "a", type: "Table", props: {} }, parent: "root" },
    ];
    expect(classifyPatchesTier(patches)).toBe("T1");
  });

  it("updateProps/updateData only is T2 (extend)", () => {
    const patches: SurfacePatch<I>[] = [{ op: "updateProps", id: "a", props: { x: 1 } }];
    expect(classifyPatchesTier(patches)).toBe("T2");
  });

  it("an addComponent carrying provisional: true is T3", () => {
    const patches: SurfacePatch<I>[] = [
      { op: "addComponent", id: "a", component: { id: "a", type: "Table", props: {}, provisional: true }, parent: "root" },
    ];
    expect(classifyPatchesTier(patches)).toBe("T3");
  });
});

describe("classifyTurnTier", () => {
  it("returns null for a turn with no canvas frame (prose/text rung)", () => {
    const frames: TurnFrame<I>[] = [{ kind: "prose", blocks: [], proposals: [] }];
    expect(classifyTurnTier(frames)).toBeNull();
  });

  it("reads the tier off the patches frame when present", () => {
    const frames: TurnFrame<I>[] = [patchesFrame([{ op: "addComponent", id: "a", component: { id: "a", type: "Table", props: {} }, parent: "root" }])];
    expect(classifyTurnTier(frames)).toBe("T1");
  });
});

describe("tierSplit", () => {
  it("T3 is always zero — nothing in this milestone sets provisional", () => {
    const sessions: TurnFrame<I>[][] = [
      [patchesFrame([{ op: "addComponent", id: "a", component: { id: "a", type: "Table", props: {} }, parent: "root" }])],
      [patchesFrame([{ op: "updateProps", id: "a", props: {} }])],
      [{ kind: "prose", blocks: [], proposals: [] }],
    ];
    const split = tierSplit(sessions);
    expect(split.T1).toBe(1);
    expect(split.T2).toBe(1);
    expect(split.T3).toBe(0);
    expect(split.excluded).toBe(1);
    expect(split.total).toBe(3);
    expect(split.note).toMatch(/T3 is 0 by construction/);
  });
});
