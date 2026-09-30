// The engine does not care what the taxonomy is — it copies `mode`, never reads it.
// A throwaway one here keeps the generators independent of any developer's intents.
const MODES = ["ALPHA", "BETA", "GAMMA"] as const;
import type { SourceRef, SurfaceComponent, SurfacePatch, SurfaceState } from "../../contracts/surface";
import type { PatchValidator } from "../../contracts/component";
import { applyPatch } from "../reducer";
import { findParentLocation, isInSubtree } from "../tree";
import { Rng } from "./rng";

const COMPONENT_TYPES = ["box", "label", "list", "panel", "chart"] as const;

let idCounter = 0;
/** Monotonic + random so ids are both unique across a whole test run and
 *  reproducible in relative shape from the seed. */
function freshId(rng: Rng, prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}-${rng.int(1e6).toString(36)}`;
}

function randomJsonValue(rng: Rng, depth = 0): unknown {
  const leafWeight = depth >= 2 ? 1 : 0.6;
  if (rng.next() < leafWeight) {
    const kind = rng.int(4);
    if (kind === 0) return rng.int(10_000) - 5000;
    if (kind === 1) return rng.pick(["alpha", "beta", "gamma", "churned", ""]);
    if (kind === 2) return rng.bool();
    return null;
  }
  if (rng.bool()) {
    const length = rng.int(3);
    return Array.from({ length }, () => randomJsonValue(rng, depth + 1));
  }
  const length = rng.int(3);
  const obj: Record<string, unknown> = {};
  for (let i = 0; i < length; i++) {
    obj[rng.pick(["count", "label", "value", "nested", "items"])] = randomJsonValue(rng, depth + 1);
  }
  return obj;
}

function randomProps(rng: Rng): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  const count = rng.int(3);
  for (let i = 0; i < count; i++) {
    props[rng.pick(["title", "value", "color", "limit"])] = randomJsonValue(rng, 1);
  }
  return props;
}

function randomSourceRef(rng: Rng): SourceRef {
  return {
    sourceId: `pack-${rng.int(5)}`,
    recordId: `record-${rng.int(50)}`,
    label: rng.pick(["Cohort export", "Live feed", "Snapshot"]),
  };
}

/** `updateData.sources`: absent (leave provenance untouched), `null`
 *  (clear), or an array (possibly empty) of refs (set). Weighted toward
 *  "absent" since that's the common case in real usage, but present/null
 *  often enough that every `updateData`-generating property test case sees
 *  a healthy mix of all three. */
function randomSources(rng: Rng): SourceRef[] | null | undefined {
  const roll = rng.next();
  if (roll < 0.5) return undefined;
  if (roll < 0.7) return null;
  const count = rng.int(3);
  return Array.from({ length: count }, () => randomSourceRef(rng));
}

export interface GeneratedState {
  state: SurfaceState;
  /** Non-root component ids present in `state.components`, for picking
   *  update/remove/move targets. */
  nonRootIds: string[];
}

/** Builds a small, valid, randomized `SurfaceState`: a root plus a handful
 *  of components in a shallow tree, some JSON-safe data, and provenance for
 *  a subset of it. */
export function randomState(rng: Rng): GeneratedState {
  const rootId = freshId(rng, "root");
  const components: Record<string, SurfaceComponent> = {
    [rootId]: { id: rootId, type: rng.pick(COMPONENT_TYPES), props: randomProps(rng) },
  };
  const nonRootIds: string[] = [];
  const extra = rng.int(5);
  for (let i = 0; i < extra; i++) {
    const id = freshId(rng, "c");
    const parentId = rng.bool(0.7) ? rng.pick([rootId, ...nonRootIds]) : rootId;
    const component: SurfaceComponent = {
      id,
      type: rng.pick(COMPONENT_TYPES),
      props: randomProps(rng),
      ...(rng.bool(0.2) ? { provisional: true } : {}),
    };
    components[id] = component;
    const parent = components[parentId]!;
    parent.children = [...(parent.children ?? []), id];
    nonRootIds.push(id);
  }

  const data: Record<string, unknown> = {};
  const dataKeys = ["cohorts", "metrics", "notes"];
  for (const key of dataKeys) {
    if (rng.bool(0.8)) data[key] = randomJsonValue(rng, 0);
  }

  const provenance: Record<string, SourceRef[]> = {};
  for (const key of Object.keys(data)) {
    if (rng.bool(0.5)) {
      provenance[`/${key}`] = [randomSourceRef(rng)];
    }
  }

  const state: SurfaceState = {
    id: freshId(rng, "surface"),
    mode: rng.pick(MODES),
    root: rootId,
    components,
    data,
    provenance,
    revision: 0,
  };
  return { state, nonRootIds };
}

/** One randomly-chosen, *structurally plausible* patch against `state` —
 *  targets existing ids, avoids cycles, etc. — so that with a permissive
 *  validator it is overwhelmingly likely to apply successfully. Returns
 *  `null` when no eligible target exists for the chosen op (e.g. no
 *  non-root component yet), which the caller should treat as "try again". */
export function randomPatch(rng: Rng, state: SurfaceState): SurfacePatch | null {
  const ids = Object.keys(state.components);
  const nonRootIds = ids.filter((id) => id !== state.root);
  const kind = rng.int(6);

  switch (kind) {
    case 0: {
      // addComponent
      const id = freshId(rng, "c");
      const component: SurfaceComponent = {
        id,
        type: rng.pick(COMPONENT_TYPES),
        props: randomProps(rng),
        ...(rng.bool(0.2) ? { provisional: true } : {}),
      };
      if (rng.bool(0.85)) {
        const parent = rng.pick(ids);
        return { op: "addComponent", id, component, parent, index: rng.int(4) };
      }
      return { op: "addComponent", id, component };
    }
    case 1: {
      // updateProps
      if (ids.length === 0) return null;
      return { op: "updateProps", id: rng.pick(ids), props: randomProps(rng) };
    }
    case 2: {
      // removeComponent
      if (nonRootIds.length === 0) return null;
      return { op: "removeComponent", id: rng.pick(nonRootIds) };
    }
    case 3: {
      // moveComponent: needs a non-root component that already has a
      // parent, and a target parent that isn't it or its own descendant.
      const movable = nonRootIds.filter((id) => findParentLocation(state, id) !== null);
      if (movable.length === 0) return null;
      const id = rng.pick(movable);
      const candidates = ids.filter((pid) => pid !== id && !isInSubtree(state, id, pid));
      if (candidates.length === 0) return null;
      return { op: "moveComponent", id, parent: rng.pick(candidates), index: rng.int(4) };
    }
    case 4: {
      // updateData
      const path = `/${rng.pick(["cohorts", "metrics", "notes", "scratch"])}${
        rng.bool(0.4) ? `/${rng.pick(["count", "label", "0"])}` : ""
      }`;
      const value = rng.bool(0.15) ? undefined : randomJsonValue(rng, 1);
      const sources = randomSources(rng);
      return { op: "updateData", path, value, sources };
    }
    default: {
      // setMode
      return { op: "setMode", mode: rng.pick(MODES) };
    }
  }
}

export interface GeneratedSequence {
  finalState: SurfaceState;
  /** Patches that were actually applied, in order. */
  applied: SurfacePatch[];
  /** Every applied patch's own inverse step(s) — usually one, occasionally
   *  two for `updateData` (see `PatchOk.inverse`) — concatenated in the
   *  same order as `applied`. Reverse this whole array to undo the
   *  sequence. */
  inverses: SurfacePatch[];
}

/** Generates and applies up to `length` random patches against `state`,
 *  skipping generation misses (`randomPatch` returning `null`) and — should
 *  it ever happen with the permissive validator — application failures,
 *  rather than treating either as a test error. */
export function generateSequence(
  rng: Rng,
  state: SurfaceState,
  length: number,
  validator: PatchValidator,
): GeneratedSequence {
  let current = state;
  const applied: SurfacePatch[] = [];
  const inverses: SurfacePatch[] = [];
  let attempts = 0;
  while (applied.length < length && attempts < length * 4) {
    attempts += 1;
    const patch = randomPatch(rng, current);
    if (!patch) continue;
    const result = applyPatch(current, patch, validator);
    if (!result.ok) continue;
    current = result.state;
    applied.push(patch);
    inverses.push(...result.inverse);
  }
  return { finalState: current, applied, inverses };
}

export { Rng };
