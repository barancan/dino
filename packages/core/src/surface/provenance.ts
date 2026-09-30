import type { DataPath, SurfaceState } from "../contracts/surface";
import { enumerateLeafPaths } from "./data-path";

/**
 * Writing a value via `updateData` is allowed without a matching
 * `SourceRef` in `provenance` — nothing in `SurfacePatch` carries one, since
 * provenance is populated by whoever introduces the value (a data adapter,
 * the composer), not by the reducer. What the reducer *does* own is making
 * the gap queryable: every leaf path in `data` that has no entry (or an
 * empty entry) in `provenance` is "unsourced" and comes back here.
 */
export function unsourcedDataPaths(state: SurfaceState): DataPath[] {
  return enumerateLeafPaths(state.data).filter((path) => {
    const refs = state.provenance[path];
    return refs === undefined || refs.length === 0;
  });
}

/** The complement: provenance entries that no longer point at anything in
 *  `data` (e.g. the value was deleted by a later `updateData`). Orphaned,
 *  not wrong — nothing prunes `provenance` automatically. */
export function orphanedProvenancePaths(state: SurfaceState): DataPath[] {
  const live = new Set(enumerateLeafPaths(state.data));
  return Object.keys(state.provenance).filter((path) => !live.has(path));
}
