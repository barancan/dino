import type { ComponentId, SurfaceComponent, SurfaceState } from "../contracts/surface";

export interface ParentLocation {
  readonly parentId: ComponentId;
  readonly index: number;
}

/** Finds the single component whose `children` array references `id`, and
 *  the index it occupies there. `null` if `id` has no parent link (it is the
 *  root, or an unlinked/provisional component — see README.md "Tier 3"). */
export function findParentLocation(state: SurfaceState, id: ComponentId): ParentLocation | null {
  for (const [parentId, component] of Object.entries(state.components)) {
    const index = component.children?.indexOf(id) ?? -1;
    if (index !== -1) {
      return { parentId, index };
    }
  }
  return null;
}

/** True when `candidateId` is `rootId` itself or reachable from `rootId` by
 *  following `children`. Used to reject moves that would create a cycle. */
export function isInSubtree(state: SurfaceState, rootId: ComponentId, candidateId: ComponentId): boolean {
  if (rootId === candidateId) return true;
  const seen = new Set<ComponentId>();
  const stack = [rootId];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (seen.has(current)) continue;
    seen.add(current);
    const component = state.components[current];
    for (const childId of component?.children ?? []) {
      if (childId === candidateId) return true;
      stack.push(childId);
    }
  }
  return false;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Builds a copy of `component` with `children` set to `children` — except
 * an empty array is normalized away to "no `children` key at all", rather
 * than left as an explicit `[]`.
 *
 * This matters for exact round-tripping: `SurfaceComponent.children` is
 * optional, so a parent can start with no `children` key, gain one via
 * `addComponent`, and later lose its last child via `removeComponent` or
 * `moveComponent`. Without normalizing, that parent would come back with an
 * explicit `children: []` instead of no key at all — a different object
 * (different `Object.keys`) from where it started, which breaks
 * byte-identical undo. Normalizing makes "no children" canonical, so the
 * add/remove-last-child pair is a true inverse regardless of how many other
 * ops happened in between.
 */
export function withChildren(component: SurfaceComponent, children: readonly string[]): SurfaceComponent {
  if (children.length === 0) {
    const { children: _drop, ...rest } = component;
    return rest;
  }
  return { ...component, children: [...children] };
}
