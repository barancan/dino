import { describe, expect, it } from "vitest";
import type { SurfaceState } from "../contracts/surface";
import { clamp, findParentLocation, isInSubtree } from "./tree";

function state(): SurfaceState {
  return {
    id: "s",
    mode: "LOCATE",
    root: "root",
    components: {
      root: { id: "root", type: "panel", props: {}, children: ["a", "b"] },
      a: { id: "a", type: "box", props: {}, children: ["c"] },
      b: { id: "b", type: "box", props: {} },
      c: { id: "c", type: "box", props: {} },
    },
    data: {},
    provenance: {},
    revision: 0,
  };
}

describe("findParentLocation", () => {
  it("finds the parent and index", () => {
    expect(findParentLocation(state(), "c")).toEqual({ parentId: "a", index: 0 });
    expect(findParentLocation(state(), "b")).toEqual({ parentId: "root", index: 1 });
  });

  it("returns null for the root", () => {
    expect(findParentLocation(state(), "root")).toBeNull();
  });

  it("returns null for an unlinked component", () => {
    const s = state();
    s.components["orphan"] = { id: "orphan", type: "box", props: {} };
    expect(findParentLocation(s, "orphan")).toBeNull();
  });
});

describe("isInSubtree", () => {
  it("is true for the root itself", () => {
    expect(isInSubtree(state(), "a", "a")).toBe(true);
  });

  it("is true for a descendant", () => {
    expect(isInSubtree(state(), "root", "c")).toBe(true);
  });

  it("is false for an unrelated node", () => {
    expect(isInSubtree(state(), "a", "b")).toBe(false);
  });
});

describe("clamp", () => {
  it("clamps within bounds", () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
  });
});
