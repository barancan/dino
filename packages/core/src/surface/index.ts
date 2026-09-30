/**
 * dino surface engine. Pure TypeScript, no React, no network. See README.md
 * for the patch semantics this module implements.
 */
export { applyPatch, applyBatch } from "./reducer";
export type { PatchResult, PatchOk, PatchErr, BatchResult, BatchOk, BatchErr } from "./types";

export { createHistory, commit, undo, redo } from "./history";
export type { SurfaceHistory, HistoryResult, HistoryOk, HistoryErr } from "./history";

export { serialize, deserialize } from "./serialize";

export { unsourcedDataPaths, orphanedProvenancePaths } from "./provenance";

export {
  parseDataPath,
  getAtPath,
  setAtPath,
  findRestorePoint,
  enumerateLeafPaths,
  encodeSegment,
  decodeSegment,
} from "./data-path";
export type { PathLookup, RestorePoint } from "./data-path";

export { findParentLocation, isInSubtree } from "./tree";
export type { ParentLocation } from "./tree";

export { DataPathError } from "./errors";
