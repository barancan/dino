import { describe, expect, it } from "vitest";
import type { SurfaceComponent, SurfacePatch, SurfaceState } from "../contracts/surface";
import { applyBatch, applyPatch } from "./reducer";
import { permissiveValidator, rejectingValidator, schemaValidator } from "./testing/validators";
import { deepEqual } from "./testing/deep-equal";
import { z } from "zod";

function baseState(overrides: Partial<SurfaceState> = {}): SurfaceState {
  const root: SurfaceComponent = { id: "root", type: "panel", props: {}, children: ["a"] };
  const a: SurfaceComponent = { id: "a", type: "box", props: { title: "A" }, children: [] };
  return {
    id: "surface-1",
    mode: "LOCATE",
    root: "root",
    components: { root, a },
    data: { cohorts: { churned: { count: 12 } }, notes: "hello" },
    provenance: {},
    revision: 0,
    ...overrides,
  };
}

describe("addComponent", () => {
  it("adds an unlinked (provisional) component with no parent", () => {
    const state = baseState();
    const patch: SurfacePatch = {
      op: "addComponent",
      id: "b",
      component: { id: "b", type: "box", props: {}, provisional: true },
    };
    const result = applyPatch(state, patch, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.components["b"]).toEqual(patch.component);
    expect(result.state.components["root"]!.children).toEqual(["a"]); // untouched
    expect(result.inverse).toEqual([{ op: "removeComponent", id: "b" }]);
  });

  it("splices into parent.children at the given index", () => {
    const state = baseState();
    const patch: SurfacePatch = {
      op: "addComponent",
      id: "b",
      component: { id: "b", type: "box", props: {} },
      parent: "root",
      index: 0,
    };
    const result = applyPatch(state, patch, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.components["root"]!.children).toEqual(["b", "a"]);
  });

  it("appends when index is omitted", () => {
    const state = baseState();
    const result = applyPatch(
      state,
      { op: "addComponent", id: "b", component: { id: "b", type: "box", props: {} }, parent: "root" },
      permissiveValidator,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.components["root"]!.children).toEqual(["a", "b"]);
  });

  it("clamps an out-of-range index", () => {
    const state = baseState();
    const result = applyPatch(
      state,
      { op: "addComponent", id: "b", component: { id: "b", type: "box", props: {} }, parent: "root", index: 99 },
      permissiveValidator,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.components["root"]!.children).toEqual(["a", "b"]);
  });

  it("rejects when patch.id and component.id diverge", () => {
    const state = baseState();
    const result = applyPatch(
      state,
      { op: "addComponent", id: "b", component: { id: "different", type: "box", props: {} } },
      permissiveValidator,
    );
    expect(result.ok).toBe(false);
  });

  it("rejects a duplicate id", () => {
    const state = baseState();
    const result = applyPatch(
      state,
      { op: "addComponent", id: "a", component: { id: "a", type: "box", props: {} } },
      permissiveValidator,
    );
    expect(result.ok).toBe(false);
  });

  it("rejects an unknown parent", () => {
    const state = baseState();
    const result = applyPatch(
      state,
      { op: "addComponent", id: "b", component: { id: "b", type: "box", props: {} }, parent: "ghost" },
      permissiveValidator,
    );
    expect(result.ok).toBe(false);
  });

  it("rejects props the validator refuses", () => {
    const state = baseState();
    const result = applyPatch(
      state,
      { op: "addComponent", id: "b", component: { id: "b", type: "box", props: {} } },
      rejectingValidator,
    );
    expect(result.ok).toBe(false);
  });

  it("is undone exactly by its inverse", () => {
    const state = baseState();
    const patch: SurfacePatch = {
      op: "addComponent",
      id: "b",
      component: { id: "b", type: "box", props: { x: 1 } },
      parent: "root",
      index: 1,
    };
    const forward = applyPatch(state, patch, permissiveValidator);
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });
});

describe("removeComponent", () => {
  it("removes the component and its parent link", () => {
    const state = baseState();
    const result = applyPatch(state, { op: "removeComponent", id: "a" }, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.components["a"]).toBeUndefined();
    // Normalized away: root's only child was removed, so `children` is
    // omitted entirely rather than left as an explicit `[]` — see
    // tree.ts `withChildren`.
    expect(result.state.components["root"]!.children).toBeUndefined();
  });

  it("rejects an unknown id", () => {
    const state = baseState();
    const result = applyPatch(state, { op: "removeComponent", id: "ghost" }, permissiveValidator);
    expect(result.ok).toBe(false);
  });

  it("rejects removing the root", () => {
    const state = baseState();
    const result = applyPatch(state, { op: "removeComponent", id: "root" }, permissiveValidator);
    expect(result.ok).toBe(false);
  });

  it("does not cascade to descendants, and its inverse restores position exactly", () => {
    const state = baseState({
      components: {
        root: { id: "root", type: "panel", props: {}, children: ["a"] },
        a: { id: "a", type: "box", props: {}, children: ["leaf"] },
        leaf: { id: "leaf", type: "box", props: {} },
      },
    });
    const result = applyPatch(state, { op: "removeComponent", id: "a" }, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // leaf survives, orphaned
    expect(result.state.components["leaf"]).toBeDefined();
    expect(result.state.components["root"]!.children).toBeUndefined();

    const back = applyBatch(result.state, result.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("removes an unlinked (tier-3 provisional) component with no parent, and its inverse restores it unlinked", () => {
    const state = baseState({
      components: {
        root: { id: "root", type: "panel", props: {} },
        orphan: { id: "orphan", type: "box", props: {}, provisional: true },
      },
    });
    const result = applyPatch(state, { op: "removeComponent", id: "orphan" }, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.components["orphan"]).toBeUndefined();
    expect(result.inverse).toEqual([
      {
        op: "addComponent",
        id: "orphan",
        component: { id: "orphan", type: "box", props: {}, provisional: true },
      },
    ]);

    const back = applyBatch(result.state, result.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });
});

describe("updateProps", () => {
  it("shallow-merges props", () => {
    const state = baseState();
    const result = applyPatch(state, { op: "updateProps", id: "a", props: { subtitle: "S" } }, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.components["a"]!.props).toEqual({ title: "A", subtitle: "S" });
  });

  it("deletes a key when the new value is undefined", () => {
    const state = baseState();
    const result = applyPatch(state, { op: "updateProps", id: "a", props: { title: undefined } }, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.components["a"]!.props).toEqual({});
    expect(result.inverse).toEqual([{ op: "updateProps", id: "a", props: { title: "A" } }]);
  });

  it("rejects an unknown id", () => {
    const state = baseState();
    const result = applyPatch(state, { op: "updateProps", id: "ghost", props: {} }, permissiveValidator);
    expect(result.ok).toBe(false);
  });

  it("validates the merged props, not just the delta", () => {
    const schema = z.object({ title: z.string() });
    const validator = schemaValidator({ box: schema });
    const state = baseState();
    // Deleting `title` makes the merged props invalid against the schema.
    const result = applyPatch(state, { op: "updateProps", id: "a", props: { title: undefined } }, validator);
    expect(result.ok).toBe(false);
  });

  it("round-trips via its inverse, including a delete", () => {
    const state = baseState();
    const forward = applyPatch(state, { op: "updateProps", id: "a", props: { title: undefined, extra: 1 } }, permissiveValidator);
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });
});

describe("moveComponent", () => {
  function treeState(): SurfaceState {
    return baseState({
      components: {
        root: { id: "root", type: "panel", props: {}, children: ["a", "b"] },
        a: { id: "a", type: "box", props: {}, children: ["c"] },
        b: { id: "b", type: "box", props: {} },
        c: { id: "c", type: "box", props: {} },
      },
    });
  }

  it("reparents and its inverse restores the exact original arrays", () => {
    const state = treeState();
    const result = applyPatch(state, { op: "moveComponent", id: "c", parent: "b", index: 0 }, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // a's only child moved away: `children` is normalized away, not left
    // as an explicit `[]` — see tree.ts `withChildren`.
    expect(result.state.components["a"]!.children).toBeUndefined();
    expect(result.state.components["b"]!.children).toEqual(["c"]);

    const back = applyBatch(result.state, result.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("reorders within the same parent and its inverse restores exact order", () => {
    const state = baseState({
      components: {
        root: { id: "root", type: "panel", props: {}, children: ["a", "b", "c", "d"] },
        a: { id: "a", type: "box", props: {} },
        b: { id: "b", type: "box", props: {} },
        c: { id: "c", type: "box", props: {} },
        d: { id: "d", type: "box", props: {} },
      },
    });
    const result = applyPatch(state, { op: "moveComponent", id: "b", parent: "root", index: 3 }, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.components["root"]!.children).toEqual(["a", "c", "d", "b"]);

    const back = applyBatch(result.state, result.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.state.components["root"]!.children).toEqual(["a", "b", "c", "d"]);
  });

  it("rejects an unknown id", () => {
    const state = treeState();
    const result = applyPatch(state, { op: "moveComponent", id: "ghost", parent: "root", index: 0 }, permissiveValidator);
    expect(result.ok).toBe(false);
  });

  it("rejects moving the root", () => {
    const state = treeState();
    const result = applyPatch(state, { op: "moveComponent", id: "root", parent: "a", index: 0 }, permissiveValidator);
    expect(result.ok).toBe(false);
  });

  it("rejects an unknown target parent", () => {
    const state = treeState();
    const result = applyPatch(state, { op: "moveComponent", id: "c", parent: "ghost", index: 0 }, permissiveValidator);
    expect(result.ok).toBe(false);
  });

  it("rejects a component being its own parent", () => {
    const state = treeState();
    const result = applyPatch(state, { op: "moveComponent", id: "a", parent: "a", index: 0 }, permissiveValidator);
    expect(result.ok).toBe(false);
  });

  it("rejects creating a cycle (moving under one's own descendant)", () => {
    const state = treeState();
    const result = applyPatch(state, { op: "moveComponent", id: "a", parent: "c", index: 0 }, permissiveValidator);
    expect(result.ok).toBe(false);
  });

  it("rejects moving a component that has no current parent", () => {
    const state = treeState();
    const withOrphan: SurfaceState = {
      ...state,
      components: { ...state.components, orphan: { id: "orphan", type: "box", props: {} } },
    };
    const result = applyPatch(withOrphan, { op: "moveComponent", id: "orphan", parent: "b", index: 0 }, permissiveValidator);
    expect(result.ok).toBe(false);
  });
});

describe("updateData", () => {
  it("writes a nested path, creating intermediate objects", () => {
    const state = baseState({ data: {} });
    const result = applyPatch(state, { op: "updateData", path: "/cohorts/churned/count", value: 5 }, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.data).toEqual({ cohorts: { churned: { count: 5 } } });
  });

  it("never touches components (same reference)", () => {
    const state = baseState();
    const result = applyPatch(state, { op: "updateData", path: "/notes", value: "updated" }, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.components).toBe(state.components);
  });

  it("deletes the key when value is undefined, and inverse restores it", () => {
    const state = baseState();
    const forward = applyPatch(state, { op: "updateData", path: "/notes", value: undefined }, permissiveValidator);
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    expect(Object.hasOwn(forward.state.data, "notes")).toBe(false);
    expect(forward.inverse).toEqual([{ op: "updateData", path: "/notes", value: "hello" }]);

    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("reports value: undefined in the inverse when the path did not previously exist", () => {
    const state = baseState({ data: {} });
    const forward = applyPatch(state, { op: "updateData", path: "/fresh", value: 1 }, permissiveValidator);
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    expect(forward.inverse).toEqual([{ op: "updateData", path: "/fresh", value: undefined }]);
  });

  it("indexes into arrays by numeric segment", () => {
    const state = baseState({ data: { list: ["a", "b", "c"] } });
    const result = applyPatch(state, { op: "updateData", path: "/list/1", value: "B" }, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.data["list"]).toEqual(["a", "B", "c"]);
  });

  it("undoes a write that auto-vivifies two levels by deleting from the shallowest new key, and round-trips", () => {
    const state = baseState({ data: {} });
    const forward = applyPatch(
      state,
      { op: "updateData", path: "/cohorts/churned/count", value: 5 },
      permissiveValidator,
    );
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    // Not "/cohorts/churned/count" — the whole `cohorts` branch is new.
    expect(forward.inverse).toEqual([{ op: "updateData", path: "/cohorts", value: undefined }]);

    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("undoes a write through an existing scalar by restoring that scalar, and round-trips", () => {
    const state = baseState({ data: { notes: null } });
    const forward = applyPatch(state, { op: "updateData", path: "/notes/0", value: "x" }, permissiveValidator);
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    expect(forward.state.data["notes"]).toEqual({ "0": "x" });
    expect(forward.inverse).toEqual([{ op: "updateData", path: "/notes", value: null }]);

    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("does not delete a parent that was already legitimately empty", () => {
    const state = baseState({ data: { metrics: {} } });
    const forward = applyPatch(state, { op: "updateData", path: "/metrics/label", value: "x" }, permissiveValidator);
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    expect(forward.inverse).toEqual([{ op: "updateData", path: "/metrics/label", value: undefined }]);

    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    // `metrics` survives as the pre-existing `{}`, not deleted wholesale.
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("deleting a non-trailing array element nulls it out rather than shifting, and round-trips", () => {
    const state = baseState({ data: { metrics: [false, true] } });
    const forward = applyPatch(state, { op: "updateData", path: "/metrics/0", value: undefined }, permissiveValidator);
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    expect(forward.state.data["metrics"]).toEqual([null, true]);

    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("deleting a trailing array element shrinks the array, and round-trips", () => {
    const state = baseState({ data: { metrics: [false, true] } });
    const forward = applyPatch(state, { op: "updateData", path: "/metrics/1", value: undefined }, permissiveValidator);
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    expect(forward.state.data["metrics"]).toEqual([false]);

    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("rejects a path with no leading slash", () => {
    const state = baseState();
    const result = applyPatch(state, { op: "updateData", path: "notes", value: 1 }, permissiveValidator);
    expect(result.ok).toBe(false);
  });

  it('rejects a bare "/" path', () => {
    const state = baseState();
    const result = applyPatch(state, { op: "updateData", path: "/", value: 1 }, permissiveValidator);
    expect(result.ok).toBe(false);
  });

  it("rejects a non-numeric segment where an array is being indexed", () => {
    const state = baseState({ data: { list: ["a", "b"] } });
    const result = applyPatch(state, { op: "updateData", path: "/list/first", value: "x" }, permissiveValidator);
    expect(result.ok).toBe(false);
  });
});

describe("updateData — provenance (sources)", () => {
  const ref = { sourceId: "p", recordId: "r", label: "Live feed" };

  it("sources absent leaves provenance untouched (same reference)", () => {
    const state = baseState({ provenance: { "/notes": [ref] } });
    const result = applyPatch(state, { op: "updateData", path: "/notes", value: "updated" }, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.provenance).toBe(state.provenance);
  });

  it("sources: array sets provenance at the write's own path", () => {
    const state = baseState({ provenance: {} });
    const result = applyPatch(
      state,
      { op: "updateData", path: "/notes", value: "updated", sources: [ref] },
      permissiveValidator,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.provenance).toEqual({ "/notes": [ref] });
  });

  it("undoing a sourced write where there was NO prior provenance clears it back to absent — not an empty array, not left behind", () => {
    const state = baseState({ provenance: {} });
    const forward = applyPatch(
      state,
      { op: "updateData", path: "/notes", value: "updated", sources: [ref] },
      permissiveValidator,
    );
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    expect(forward.inverse).toEqual([{ op: "updateData", path: "/notes", value: "hello", sources: null }]);

    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(Object.hasOwn(back.state.provenance, "/notes")).toBe(false);
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("undoing a sourced write where provenance ALREADY existed restores the exact prior array", () => {
    const priorRef = { sourceId: "old", recordId: "1", label: "Snapshot" };
    const state = baseState({ provenance: { "/notes": [priorRef] } });
    const forward = applyPatch(
      state,
      { op: "updateData", path: "/notes", value: "updated", sources: [ref] },
      permissiveValidator,
    );
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    expect(forward.inverse).toEqual([
      { op: "updateData", path: "/notes", value: "hello", sources: [priorRef] },
    ]);

    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("sources: null clears existing provenance, and round-trips", () => {
    const state = baseState({ provenance: { "/notes": [ref] } });
    const forward = applyPatch(
      state,
      { op: "updateData", path: "/notes", value: "updated", sources: null },
      permissiveValidator,
    );
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    expect(Object.hasOwn(forward.state.provenance, "/notes")).toBe(false);
    expect(forward.inverse).toEqual([{ op: "updateData", path: "/notes", value: "hello", sources: [ref] }]);

    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("sources: null when nothing existed is a no-op that still round-trips", () => {
    const state = baseState({ provenance: {} });
    const forward = applyPatch(
      state,
      { op: "updateData", path: "/notes", value: "updated", sources: null },
      permissiveValidator,
    );
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    expect(Object.hasOwn(forward.state.provenance, "/notes")).toBe(false);

    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("a write that auto-vivifies AND carries sources needs two inverse steps, and both round-trip exactly", () => {
    const state = baseState({ data: {}, provenance: {} });
    const forward = applyPatch(
      state,
      { op: "updateData", path: "/cohorts/churned/count", value: 5, sources: [ref] },
      permissiveValidator,
    );
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    expect(forward.state.data).toEqual({ cohorts: { churned: { count: 5 } } });
    expect(forward.state.provenance).toEqual({ "/cohorts/churned/count": [ref] });

    // Step 1 clears provenance at the EXACT deep path the write named; step
    // 2 deletes the shallow, newly-vivified branch from `data`. A single
    // {path, value, sources} tuple cannot express both — see README.md.
    expect(forward.inverse).toEqual([
      { op: "updateData", path: "/cohorts/churned/count", value: undefined, sources: null },
      { op: "updateData", path: "/cohorts", value: undefined },
    ]);

    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
    expect(Object.hasOwn(back.state.provenance, "/cohorts/churned/count")).toBe(false);
  });

  it("the two-step inverse round-trips even applied in the opposite relative order (order-independence)", () => {
    const state = baseState({ data: {}, provenance: {} });
    const forward = applyPatch(
      state,
      { op: "updateData", path: "/cohorts/churned/count", value: 5, sources: [ref] },
      permissiveValidator,
    );
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;

    const reversedSteps = [...forward.inverse].reverse();
    const back = applyBatch(forward.state, reversedSteps, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("a write through an existing scalar, with sources, also round-trips via two steps", () => {
    const state = baseState({ data: { notes: null }, provenance: {} });
    const forward = applyPatch(
      state,
      { op: "updateData", path: "/notes/0", value: "x", sources: [ref] },
      permissiveValidator,
    );
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    expect(forward.inverse).toEqual([
      { op: "updateData", path: "/notes/0", value: undefined, sources: null },
      { op: "updateData", path: "/notes", value: null },
    ]);

    const back = applyBatch(forward.state, forward.inverse, permissiveValidator);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(deepEqual(back.state, state)).toBe(true);
  });

  it("an auto-vivifying write with NO sources stays a single-step inverse (unchanged from before this feature)", () => {
    const state = baseState({ data: {}, provenance: {} });
    const forward = applyPatch(
      state,
      { op: "updateData", path: "/cohorts/churned/count", value: 5 },
      permissiveValidator,
    );
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;
    expect(forward.inverse).toEqual([{ op: "updateData", path: "/cohorts", value: undefined }]);
  });

  it("participates correctly inside a larger batch's undo", () => {
    const state = baseState({ data: {}, provenance: {} });
    const patches: SurfacePatch[] = [
      { op: "setMode", mode: "COMPARE" },
      { op: "updateData", path: "/cohorts/churned/count", value: 5, sources: [ref] },
      { op: "updateProps", id: "a", props: { title: "A2" } },
    ];
    const result = applyBatch(state, patches, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const undone = applyBatch(result.state, [...result.inverse].reverse(), permissiveValidator);
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(deepEqual(undone.state, state)).toBe(true);
  });
});

describe("setMode", () => {
  it("sets mode and inverts to the previous mode", () => {
    const state = baseState({ mode: "LOCATE" });
    const result = applyPatch(state, { op: "setMode", mode: "COMPARE" }, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.mode).toBe("COMPARE");
    expect(result.inverse).toEqual([{ op: "setMode", mode: "LOCATE" }]);
  });
});

describe("applyPatch", () => {
  it("rejects a structurally invalid patch without throwing", () => {
    const state = baseState();
    // @ts-expect-error deliberately malformed for the test — not a valid op
    const result = applyPatch(state, { op: "nonsense" }, permissiveValidator);
    expect(result.ok).toBe(false);
  });

  it("never mutates the input state", () => {
    const state = baseState();
    const snapshot = JSON.parse(JSON.stringify(state));
    applyPatch(state, { op: "setMode", mode: "COMPARE" }, permissiveValidator);
    applyPatch(state, { op: "removeComponent", id: "a" }, permissiveValidator);
    applyPatch(state, { op: "updateData", path: "/notes", value: "x" }, permissiveValidator);
    expect(deepEqual(state, snapshot)).toBe(true);
  });
});

describe("applyBatch", () => {
  it("applies all patches and returns inverses in matching order", () => {
    const state = baseState();
    const patches: SurfacePatch[] = [
      { op: "setMode", mode: "COMPARE" },
      { op: "updateProps", id: "a", props: { title: "A2" } },
      { op: "updateData", path: "/notes", value: "updated" },
    ];
    const result = applyBatch(state, patches, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.mode).toBe("COMPARE");
    expect(result.state.components["a"]!.props["title"]).toBe("A2");
    expect(result.state.data["notes"]).toBe("updated");

    const undone = applyBatch(result.state, [...result.inverse].reverse(), permissiveValidator);
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(deepEqual(undone.state, state)).toBe(true);
  });

  it("is atomic: one invalid patch fails the whole batch, state untouched", () => {
    const state = baseState();
    const snapshot = JSON.parse(JSON.stringify(state));
    const patches: SurfacePatch[] = [
      { op: "setMode", mode: "COMPARE" },
      { op: "updateProps", id: "ghost", props: {} }, // unknown id
      { op: "updateData", path: "/notes", value: "updated" },
    ];
    const result = applyBatch(state, patches, permissiveValidator);
    expect(result.ok).toBe(false);
    expect(deepEqual(state, snapshot)).toBe(true);
  });

  it("is atomic when the failure is a validator rejection", () => {
    const state = baseState();
    const snapshot = JSON.parse(JSON.stringify(state));
    const patches: SurfacePatch[] = [
      { op: "setMode", mode: "COMPARE" },
      { op: "updateProps", id: "a", props: { title: "A2" } },
    ];
    const result = applyBatch(state, patches, rejectingValidator);
    expect(result.ok).toBe(false);
    expect(deepEqual(state, snapshot)).toBe(true);
  });
});
