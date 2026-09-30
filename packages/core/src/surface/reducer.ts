import { surfacePatchSchema } from "../contracts/surface";
import type { SourceRef, SurfaceComponent, SurfacePatch, SurfaceState } from "../contracts/surface";
import type { PatchValidator } from "../contracts/component";
import { DataPathError } from "./errors";
import { encodeSegment, findRestorePoint, parseDataPath, setAtPath } from "./data-path";
import { clamp, findParentLocation, isInSubtree, withChildren } from "./tree";
import type { BatchResult, PatchErr, PatchOk, PatchResult } from "./types";

function err(error: string): PatchErr {
  return { ok: false, error };
}
function ok<I extends string = string>(state: SurfaceState<I>, inverse: readonly SurfacePatch<I>[]): PatchOk<I> {
  return { ok: true, state, inverse };
}

function applyAddComponent<I extends string = string>(
  state: SurfaceState<I>,
  patch: Extract<SurfacePatch<I>, { op: "addComponent" }>,
  validator: PatchValidator,
): PatchResult<I> {
  if (patch.id !== patch.component.id) {
    return err(
      `addComponent: patch.id ("${patch.id}") must match component.id ("${patch.component.id}")`,
    );
  }
  if (Object.hasOwn(state.components, patch.id)) {
    return err(`addComponent: component "${patch.id}" already exists`);
  }
  if (patch.parent !== undefined && !Object.hasOwn(state.components, patch.parent)) {
    return err(`addComponent: unknown parent component "${patch.parent}"`);
  }
  const validated = validator.validateProps(patch.component.type, patch.component.props);
  if (!validated.ok) {
    return err(`addComponent: invalid props for type "${patch.component.type}": ${validated.error}`);
  }
  if (validator.validateSlot) {
    const slotCheck = validator.validateSlot(patch.component.type, patch.component.slot);
    if (!slotCheck.ok) {
      return err(`addComponent: ${slotCheck.error}`);
    }
  }

  const components: Record<string, SurfaceComponent> = { ...state.components, [patch.id]: patch.component };
  if (patch.parent !== undefined) {
    const parentComponent = components[patch.parent];
    if (!parentComponent) {
      // Unreachable: existence was checked above. Kept for type-safety under
      // noUncheckedIndexedAccess.
      return err(`addComponent: unknown parent component "${patch.parent}"`);
    }
    const children = parentComponent.children ? parentComponent.children.slice() : [];
    const insertAt = clamp(patch.index ?? children.length, 0, children.length);
    children.splice(insertAt, 0, patch.id);
    components[patch.parent] = { ...parentComponent, children };
  }

  const nextState: SurfaceState<I> = { ...state, components };
  // removeComponent recomputes the parent/index from state itself, so it is
  // the correct inverse regardless of where this insert landed.
  const inverse: SurfacePatch<I> = { op: "removeComponent", id: patch.id };
  return ok(nextState, [inverse]);
}

function applyRemoveComponent<I extends string = string>(
  state: SurfaceState<I>,
  patch: Extract<SurfacePatch<I>, { op: "removeComponent" }>,
): PatchResult<I> {
  const existing = state.components[patch.id];
  if (!existing) {
    return err(`removeComponent: unknown component "${patch.id}"`);
  }
  if (patch.id === state.root) {
    return err(`removeComponent: cannot remove the root component "${patch.id}"`);
  }

  const location = findParentLocation(state, patch.id);
  const components: Record<string, SurfaceComponent> = { ...state.components };
  delete components[patch.id];
  if (location) {
    const parentComponent = components[location.parentId];
    if (parentComponent?.children) {
      components[location.parentId] = withChildren(
        parentComponent,
        parentComponent.children.filter((childId) => childId !== patch.id),
      );
    }
  }

  const nextState: SurfaceState<I> = { ...state, components };
  const inverse: SurfacePatch<I> = {
    op: "addComponent",
    id: patch.id,
    component: existing,
    ...(location ? { parent: location.parentId, index: location.index } : {}),
  };
  return ok(nextState, [inverse]);
}

function applyUpdateProps<I extends string = string>(
  state: SurfaceState<I>,
  patch: Extract<SurfacePatch<I>, { op: "updateProps" }>,
  validator: PatchValidator,
): PatchResult<I> {
  const existing = state.components[patch.id];
  if (!existing) {
    return err(`updateProps: unknown component "${patch.id}"`);
  }

  const mergedProps: Record<string, unknown> = { ...existing.props };
  const oldForInverse: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch.props)) {
    oldForInverse[key] = Object.hasOwn(existing.props, key) ? existing.props[key] : undefined;
    if (value === undefined) {
      delete mergedProps[key];
    } else {
      mergedProps[key] = value;
    }
  }

  const validated = validator.validateProps(existing.type, mergedProps);
  if (!validated.ok) {
    return err(`updateProps: invalid props for type "${existing.type}": ${validated.error}`);
  }

  const components: Record<string, SurfaceComponent> = {
    ...state.components,
    [patch.id]: { ...existing, props: mergedProps },
  };
  const nextState: SurfaceState<I> = { ...state, components };
  const inverse: SurfacePatch<I> = { op: "updateProps", id: patch.id, props: oldForInverse };
  return ok(nextState, [inverse]);
}

function applyMoveComponent<I extends string = string>(
  state: SurfaceState<I>,
  patch: Extract<SurfacePatch<I>, { op: "moveComponent" }>,
  validator: PatchValidator,
): PatchResult<I> {
  const existing = state.components[patch.id];
  if (!existing) {
    return err(`moveComponent: unknown component "${patch.id}"`);
  }
  if (patch.id === state.root) {
    return err(`moveComponent: cannot move the root component "${patch.id}"`);
  }
  // Defensive, not load-bearing: `moveComponent` never changes `slot`, so a
  // component that was valid when added is still valid here — this only
  // catches a `principles.layout` that changed out from under an already-
  // placed component (region removed/renamed between deploys).
  if (validator.validateSlot) {
    const slotCheck = validator.validateSlot(existing.type, existing.slot);
    if (!slotCheck.ok) {
      return err(`moveComponent: ${slotCheck.error}`);
    }
  }
  if (!Object.hasOwn(state.components, patch.parent)) {
    return err(`moveComponent: unknown parent component "${patch.parent}"`);
  }
  if (patch.parent === patch.id) {
    return err(`moveComponent: component "${patch.id}" cannot be its own parent`);
  }
  if (isInSubtree(state, patch.id, patch.parent)) {
    return err(
      `moveComponent: would create a cycle ("${patch.parent}" is "${patch.id}" or one of its descendants)`,
    );
  }
  const location = findParentLocation(state, patch.id);
  if (!location) {
    return err(
      `moveComponent: component "${patch.id}" has no current parent to move from; link it with addComponent first`,
    );
  }

  const components: Record<string, SurfaceComponent> = { ...state.components };
  const oldParent = components[location.parentId];
  if (!oldParent) {
    return err(`moveComponent: unknown parent component "${location.parentId}"`);
  }
  const withoutFromOld = (oldParent.children ?? []).filter((childId) => childId !== patch.id);
  components[location.parentId] = withChildren(oldParent, withoutFromOld);

  const targetParent = components[patch.parent];
  if (!targetParent) {
    return err(`moveComponent: unknown parent component "${patch.parent}"`);
  }
  const targetChildrenBase = patch.parent === location.parentId ? withoutFromOld : (targetParent.children ?? []);
  const insertAt = clamp(patch.index, 0, targetChildrenBase.length);
  const nextChildren = targetChildrenBase.slice();
  nextChildren.splice(insertAt, 0, patch.id);
  components[patch.parent] = withChildren(components[patch.parent]!, nextChildren);

  const nextState: SurfaceState<I> = { ...state, components };
  const inverse: SurfacePatch<I> = { op: "moveComponent", id: patch.id, parent: location.parentId, index: location.index };
  return ok(nextState, [inverse]);
}

function applyUpdateData<I extends string = string>(
  state: SurfaceState<I>,
  patch: Extract<SurfacePatch<I>, { op: "updateData" }>,
): PatchResult<I> {
  try {
    const segments = parseDataPath(patch.path);
    // Computed from `state.data`/`state.provenance` BEFORE the write — see
    // `findRestorePoint` for why the value side can't be reconstructed after
    // the fact, and README.md for why the same is true of provenance.
    const restore = findRestorePoint(state.data, segments);
    const nextData = setAtPath(state.data, segments, patch.value);

    // `sources` is `.nullish()`: absent leaves provenance untouched, an
    // array sets it, `null` clears it. Keyed by `patch.path` EXACTLY — the
    // literal path this write's caller named — never by `restore.path`,
    // which may be a shallower ancestor purely for the value's sake.
    const sources = patch.sources;
    const provenanceTouched = sources !== undefined;
    let nextProvenance = state.provenance;
    if (sources !== undefined) {
      nextProvenance = { ...state.provenance };
      if (sources === null) {
        delete nextProvenance[patch.path];
      } else {
        nextProvenance[patch.path] = sources;
      }
    }

    // `components` is intentionally the SAME reference: updateData never
    // restructures the component graph. See surface/README.md.
    const nextState: SurfaceState<I> = { ...state, data: nextData, provenance: nextProvenance };

    const shortened = restore.path.length < segments.length;
    const restorePath = `/${restore.path.map(encodeSegment).join("/")}`;

    let inverse: SurfacePatch<I>[];
    if (!shortened) {
      // The ordinary case: the value's restore point IS the write's own
      // path, so one patch carries both value and provenance.
      inverse = [
        {
          op: "updateData",
          path: patch.path,
          value: restore.value,
          ...(provenanceTouched ? { sources: priorSources(state, patch.path) } : {}),
        },
      ];
    } else if (!provenanceTouched) {
      // The write auto-vivified or overwrote through a scalar, but touched
      // no provenance — exactly the pre-existing shortened-path case.
      inverse = [{ op: "updateData", path: restorePath, value: restore.value }];
    } else {
      // Both at once: the value's restore point is a shallower ANCESTOR of
      // `patch.path` (findRestorePoint only shortens when `patch.path`
      // itself didn't exist before), but `sources` must be restored/cleared
      // at `patch.path` exactly. One `{path, value, sources}` tuple cannot
      // name two different paths, so this takes two steps — see README.md
      // for why they're safe to apply in either relative order:
      //  1. patch.path itself: it did not exist a moment ago (guaranteed by
      //     `shortened`), so its value-restore is a no-op-safe delete;
      //     `sources` clears/restores provenance at the exact key the
      //     forward write touched.
      //  2. restorePath (the shallower ancestor): restores the value —
      //     this alone is enough to fully undo the value side, regardless
      //     of what step 1 already did to the (now superseded) subtree.
      inverse = [
        { op: "updateData", path: patch.path, value: undefined, sources: priorSources(state, patch.path) },
        { op: "updateData", path: restorePath, value: restore.value },
      ];
    }
    return ok(nextState, inverse);
  } catch (error) {
    if (error instanceof DataPathError) {
      return err(`updateData: ${error.message}`);
    }
    throw error;
  }
}

/** What `provenance[path]` was, in the "restore/clear via `sources`" shape:
 *  the exact array if the key existed, `null` (clear) if it did not. */
function priorSources(state: SurfaceState, path: string): SourceRef[] | null {
  return Object.hasOwn(state.provenance, path) ? state.provenance[path]! : null;
}

function applySetMode<I extends string = string>(state: SurfaceState<I>, patch: Extract<SurfacePatch<I>, { op: "setMode" }>): PatchResult<I> {
  const inverse: SurfacePatch<I> = { op: "setMode", mode: state.mode };
  const nextState: SurfaceState<I> = { ...state, mode: patch.mode };
  return ok(nextState, [inverse]);
}

/**
 * Applies one patch to `state` and returns the new state plus the patch that
 * exactly undoes it. Pure: never mutates `state`, and never throws — any
 * failure (validation, an unknown ComponentId, a malformed DataPath) comes
 * back as `{ ok: false, error }`.
 *
 * `validator` gates `addComponent` and `updateProps`, which are the only ops
 * that introduce or change component props. This is how the reducer stays
 * independent of `src/ui/` — see contracts/component.ts `PatchValidator`.
 */
export function applyPatch<I extends string = string>(
  state: SurfaceState<I>,
  patch: SurfacePatch<I>, validator: PatchValidator): PatchResult<I> {
  const parsed = surfacePatchSchema.safeParse(patch);
  if (!parsed.success) {
    return err(`invalid patch: ${parsed.error.message}`);
  }
  // The parse is a SHAPE check, not a taxonomy check — the runtime narrows `mode`
  // to the developer's intents before anything reaches the engine, and parsing
  // leaves `mode` unchanged. So this narrowing is true, and it keeps Zod's
  // unknown-key stripping rather than dispatching on the raw input.
  const p = parsed.data as SurfacePatch<I>;
  switch (p.op) {
    case "addComponent":
      return applyAddComponent(state, p, validator);
    case "removeComponent":
      return applyRemoveComponent(state, p);
    case "updateProps":
      return applyUpdateProps(state, p, validator);
    case "moveComponent":
      return applyMoveComponent(state, p, validator);
    case "updateData":
      return applyUpdateData(state, p);
    case "setMode":
      return applySetMode(state, p);
  }
}

/**
 * Applies patches in order. Atomic: if any patch fails, `state` — the value
 * originally passed in — is untouched and the caller gets `{ ok: false }`;
 * no partial state is ever returned.
 */
export function applyBatch<I extends string = string>(
  state: SurfaceState<I>,
  patches: readonly SurfacePatch<I>[],
  validator: PatchValidator,
): BatchResult<I> {
  let current = state;
  const inverses: SurfacePatch<I>[] = [];
  for (const patch of patches) {
    const result = applyPatch(current, patch, validator);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    current = result.state;
    inverses.push(...result.inverse);
  }
  return { ok: true, state: current, inverse: inverses };
}
