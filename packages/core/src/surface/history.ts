import type { SurfacePatch, SurfaceState } from "../contracts/surface";
import type { PatchValidator } from "../contracts/component";
import { applyBatch } from "./reducer";

/**
 * `revision` bookkeeping lives here, not in the reducer. `applyPatch` /
 * `applyBatch` are direction-agnostic — they cannot tell a "forward" patch
 * from an "undo" patch, since an inverse is just another `SurfacePatch` — so
 * if they bumped `revision` on every application it would never come back
 * to its original value after an undo, breaking the core round-trip
 * guarantee. Instead, `revision` counts *committed turns*: `commit` bumps it
 * by exactly one no matter how many patches were in the batch, `undo` steps
 * it back down, `redo` steps it back up.
 */
export interface SurfaceHistory<I extends string = string> {
  readonly state: SurfaceState<I>;
  /** One entry per commit, each the inverse of that commit's batch (in the
   *  order the batch was applied — reverse it to undo). */
  readonly undoStack: readonly (readonly SurfacePatch<I>[])[];
  readonly redoStack: readonly (readonly SurfacePatch<I>[])[];
}

export function createHistory<I extends string = string>(state: SurfaceState<I>): SurfaceHistory<I> {
  return { state, undoStack: [], redoStack: [] };
}

export interface HistoryOk<I extends string = string> {
  readonly ok: true;
  readonly history: SurfaceHistory<I>;
}
export interface HistoryErr {
  readonly ok: false;
  readonly error: string;
}
export type HistoryResult<I extends string = string> = HistoryOk<I> | HistoryErr;

/** Applies `patches` as one atomic, undoable turn. Committing clears the
 *  redo stack — the standard undo/redo rule: once you commit something new,
 *  the old "future" is no longer reachable by redo. An empty patch list is a
 *  no-op (no history entry, `revision` unchanged). */
export function commit<I extends string = string>(
  history: SurfaceHistory<I>,
  patches: readonly SurfacePatch<I>[],
  validator: PatchValidator,
): HistoryResult<I> {
  if (patches.length === 0) {
    return { ok: true, history };
  }
  const result = applyBatch(history.state, patches, validator);
  if (!result.ok) {
    return { ok: false, error: result.error };
  }
  const committedState: SurfaceState<I> = { ...result.state, revision: history.state.revision + 1 };
  return {
    ok: true,
    history: {
      state: committedState,
      undoStack: [...history.undoStack, result.inverse],
      redoStack: [],
    },
  };
}

/** Reverts the most recent commit. A no-op (returns `history` unchanged) if
 *  there is nothing to undo. */
export function undo<I extends string = string>(history: SurfaceHistory<I>, validator: PatchValidator): SurfaceHistory<I> {
  const top = history.undoStack.at(-1);
  if (!top) return history;
  const undoBatch = [...top].reverse();
  const result = applyBatch(history.state, undoBatch, validator);
  if (!result.ok) {
    // The inverse of a commit this package produced should always re-apply.
    // If it doesn't, refuse to move rather than corrupt `revision`.
    return history;
  }
  const nextState: SurfaceState<I> = { ...result.state, revision: history.state.revision - 1 };
  const redoBatch = [...result.inverse].reverse();
  return {
    state: nextState,
    undoStack: history.undoStack.slice(0, -1),
    redoStack: [...history.redoStack, redoBatch],
  };
}

/** Re-applies the most recently undone commit. A no-op if there is nothing
 *  to redo, or if a commit happened after the undo (redo stack was
 *  cleared). */
export function redo<I extends string = string>(history: SurfaceHistory<I>, validator: PatchValidator): SurfaceHistory<I> {
  const top = history.redoStack.at(-1);
  if (!top) return history;
  const result = applyBatch(history.state, top, validator);
  if (!result.ok) {
    return history;
  }
  const nextState: SurfaceState<I> = { ...result.state, revision: history.state.revision + 1 };
  return {
    state: nextState,
    undoStack: [...history.undoStack, result.inverse],
    redoStack: history.redoStack.slice(0, -1),
  };
}
