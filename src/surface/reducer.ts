import { surfacePatchSchema } from "@/contracts/surface";
import type { SurfaceComponent, SurfacePatch, SurfaceState } from "@/contracts/surface";
import type { PatchValidator } from "@/contracts/component";
import { DataPathError } from "./errors";
import { encodeSegment, findRestorePoint, parseDataPath, setAtPath } from "./data-path";
import { clamp, findParentLocation, isInSubtree, withChildren } from "./tree";
import type { BatchResult, PatchErr, PatchOk, PatchResult } from "./types";

function err(error: string): PatchErr {
  return { ok: false, error };
}
function ok(state: SurfaceState, inverse: SurfacePatch): PatchOk {
  return { ok: true, state, inverse };
}

function applyAddComponent(
  state: SurfaceState,
  patch: Extract<SurfacePatch, { op: "addComponent" }>,
  validator: PatchValidator,
): PatchResult {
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

  const nextState: SurfaceState = { ...state, components };
  // removeComponent recomputes the parent/index from state itself, so it is
  // the correct inverse regardless of where this insert landed.
  const inverse: SurfacePatch = { op: "removeComponent", id: patch.id };
  return ok(nextState, inverse);
}

function applyRemoveComponent(
  state: SurfaceState,
  patch: Extract<SurfacePatch, { op: "removeComponent" }>,
): PatchResult {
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

  const nextState: SurfaceState = { ...state, components };
  const inverse: SurfacePatch = {
    op: "addComponent",
    id: patch.id,
    component: existing,
    ...(location ? { parent: location.parentId, index: location.index } : {}),
  };
  return ok(nextState, inverse);
}

function applyUpdateProps(
  state: SurfaceState,
  patch: Extract<SurfacePatch, { op: "updateProps" }>,
  validator: PatchValidator,
): PatchResult {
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
  const nextState: SurfaceState = { ...state, components };
  const inverse: SurfacePatch = { op: "updateProps", id: patch.id, props: oldForInverse };
  return ok(nextState, inverse);
}

function applyMoveComponent(
  state: SurfaceState,
  patch: Extract<SurfacePatch, { op: "moveComponent" }>,
): PatchResult {
  const existing = state.components[patch.id];
  if (!existing) {
    return err(`moveComponent: unknown component "${patch.id}"`);
  }
  if (patch.id === state.root) {
    return err(`moveComponent: cannot move the root component "${patch.id}"`);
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

  const nextState: SurfaceState = { ...state, components };
  const inverse: SurfacePatch = { op: "moveComponent", id: patch.id, parent: location.parentId, index: location.index };
  return ok(nextState, inverse);
}

function applyUpdateData(
  state: SurfaceState,
  patch: Extract<SurfacePatch, { op: "updateData" }>,
): PatchResult {
  try {
    const segments = parseDataPath(patch.path);
    // Computed from `state.data` BEFORE the write — see `findRestorePoint`
    // for why this can't be reconstructed after the fact.
    const restore = findRestorePoint(state.data, segments);
    const nextData = setAtPath(state.data, segments, patch.value);
    // `components` is intentionally the SAME reference: updateData never
    // restructures the component graph. See surface/README.md.
    const nextState: SurfaceState = { ...state, data: nextData };
    const inverse: SurfacePatch = {
      op: "updateData",
      path: `/${restore.path.map(encodeSegment).join("/")}`,
      value: restore.value,
    };
    return ok(nextState, inverse);
  } catch (error) {
    if (error instanceof DataPathError) {
      return err(`updateData: ${error.message}`);
    }
    throw error;
  }
}

function applySetMode(state: SurfaceState, patch: Extract<SurfacePatch, { op: "setMode" }>): PatchResult {
  const inverse: SurfacePatch = { op: "setMode", mode: state.mode };
  const nextState: SurfaceState = { ...state, mode: patch.mode };
  return ok(nextState, inverse);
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
export function applyPatch(state: SurfaceState, patch: SurfacePatch, validator: PatchValidator): PatchResult {
  const parsed = surfacePatchSchema.safeParse(patch);
  if (!parsed.success) {
    return err(`invalid patch: ${parsed.error.message}`);
  }
  const p = parsed.data;
  switch (p.op) {
    case "addComponent":
      return applyAddComponent(state, p, validator);
    case "removeComponent":
      return applyRemoveComponent(state, p);
    case "updateProps":
      return applyUpdateProps(state, p, validator);
    case "moveComponent":
      return applyMoveComponent(state, p);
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
export function applyBatch(
  state: SurfaceState,
  patches: readonly SurfacePatch[],
  validator: PatchValidator,
): BatchResult {
  let current = state;
  const inverses: SurfacePatch[] = [];
  for (const patch of patches) {
    const result = applyPatch(current, patch, validator);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    current = result.state;
    inverses.push(result.inverse);
  }
  return { ok: true, state: current, inverse: inverses };
}
