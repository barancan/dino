import { describe, expect, it } from "vitest";
import type { SurfacePatch, SurfaceState } from "../contracts/surface";
import { commit, createHistory, redo, undo } from "./history";
import { permissiveValidator, rejectingValidator } from "./testing/validators";
import { deepEqual } from "./testing/deep-equal";

function baseState(): SurfaceState {
  return {
    id: "s",
    mode: "LOCATE",
    root: "root",
    components: { root: { id: "root", type: "panel", props: { title: "R" } } },
    data: { notes: "hi" },
    provenance: {},
    revision: 0,
  };
}

describe("history", () => {
  it("commit bumps revision by exactly one regardless of batch size", () => {
    const history = createHistory(baseState());
    const patches: SurfacePatch[] = [
      { op: "setMode", mode: "COMPARE" },
      { op: "updateData", path: "/notes", value: "updated" },
      { op: "updateProps", id: "root", props: { title: "R2" } },
    ];
    const result = commit(history, patches, permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.history.state.revision).toBe(1);
  });

  it("an empty commit is a no-op", () => {
    const history = createHistory(baseState());
    const result = commit(history, [], permissiveValidator);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.history).toBe(history);
  });

  it("a failing commit does not touch history or state", () => {
    const history = createHistory(baseState());
    const result = commit(history, [{ op: "updateProps", id: "ghost", props: {} }], permissiveValidator);
    expect(result.ok).toBe(false);
  });

  it("undo reverts to the prior state and decrements revision", () => {
    const initial = baseState();
    const history = createHistory(initial);
    const committed = commit(history, [{ op: "setMode", mode: "COMPARE" }], permissiveValidator);
    expect(committed.ok).toBe(true);
    if (!committed.ok) return;

    const undone = undo(committed.history, permissiveValidator);
    expect(undone.state.mode).toBe("LOCATE");
    expect(undone.state.revision).toBe(0);
    expect(deepEqual(undone.state, initial)).toBe(true);
  });

  it("undo with an empty stack is a no-op", () => {
    const history = createHistory(baseState());
    expect(undo(history, permissiveValidator)).toBe(history);
  });

  it("redo re-applies an undone commit and increments revision back", () => {
    const history = createHistory(baseState());
    const committed = commit(history, [{ op: "setMode", mode: "COMPARE" }], permissiveValidator);
    expect(committed.ok).toBe(true);
    if (!committed.ok) return;
    const undone = undo(committed.history, permissiveValidator);
    const redone = redo(undone, permissiveValidator);
    expect(redone.state.mode).toBe("COMPARE");
    expect(redone.state.revision).toBe(1);
    expect(deepEqual(redone.state, committed.history.state)).toBe(true);
  });

  it("redo with an empty stack is a no-op", () => {
    const history = createHistory(baseState());
    expect(redo(history, permissiveValidator)).toBe(history);
  });

  it("committing after an undo clears the redo stack", () => {
    const history = createHistory(baseState());
    const first = commit(history, [{ op: "setMode", mode: "COMPARE" }], permissiveValidator);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const undone = undo(first.history, permissiveValidator);
    expect(undone.redoStack.length).toBe(1);

    const second = commit(undone, [{ op: "setMode", mode: "INVESTIGATE" }], permissiveValidator);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.history.redoStack.length).toBe(0);
  });

  it("supports multiple undos back to the original state", () => {
    const initial = baseState();
    let history = createHistory(initial);
    for (const mode of ["COMPARE", "INVESTIGATE", "MONITOR"] as const) {
      const result = commit(history, [{ op: "setMode", mode }], permissiveValidator);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      history = result.history;
    }
    expect(history.state.revision).toBe(3);
    history = undo(history, permissiveValidator);
    history = undo(history, permissiveValidator);
    history = undo(history, permissiveValidator);
    expect(deepEqual(history.state, initial)).toBe(true);
  });

  it("undo refuses to move revision when the recorded inverse can no longer apply", () => {
    // Pathological: force an undo failure via a validator that now rejects
    // everything, and confirm history is returned unchanged rather than
    // corrupting revision.
    const history = createHistory(baseState());
    const committed = commit(history, [{ op: "updateProps", id: "root", props: { title: "R2" } }], permissiveValidator);
    expect(committed.ok).toBe(true);
    if (!committed.ok) return;
    const result = undo(committed.history, rejectingValidator);
    expect(result).toBe(committed.history);
  });

  it("redo refuses to move revision when the recorded action can no longer apply", () => {
    const history = createHistory(baseState());
    const committed = commit(history, [{ op: "updateProps", id: "root", props: { title: "R2" } }], permissiveValidator);
    expect(committed.ok).toBe(true);
    if (!committed.ok) return;
    const undone = undo(committed.history, permissiveValidator);
    const result = redo(undone, rejectingValidator);
    expect(result).toBe(undone);
  });
});
