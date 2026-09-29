import type { DataPath, SourceRef, SurfacePatch, SurfaceState } from "@/contracts/surface";
import { applyBatch, orphanedProvenancePaths, unsourcedDataPaths } from "@/surface";
import { catalogValidator } from "./catalog-validator";

/**
 * Spec item 5: "every rendered value traces to a `SourceRef`. A value with
 * no provenance fails." `unsourcedDataPaths`/`orphanedProvenancePaths` are
 * Agent A's real, merged functions — this module doesn't reimplement the
 * check, it applies it and reports pass/fail the way the eval report wants
 * to read it.
 *
 * There is no composer (F) yet to produce a real `SurfaceState` to check —
 * so `sampleGroundedSurface`/`sampleUngroundedSurface` build one the same
 * way F eventually will: real patches, through the real reducer
 * (`applyBatch`) and the real catalog validator, referencing real fixture
 * data (DINO-101, the linear pack). This proves the CHECK is correct and
 * ready; it is not a claim that F's real output will pass it.
 */
export interface GroundingReport {
  unsourced: DataPath[];
  orphaned: DataPath[];
  pass: boolean;
}

export function checkGrounding(state: SurfaceState): GroundingReport {
  const unsourced = unsourcedDataPaths(state);
  const orphaned = orphanedProvenancePaths(state);
  return { unsourced, orphaned, pass: unsourced.length === 0 };
}

const ISSUE_101_SOURCE: SourceRef = {
  packId: "linear",
  recordId: "issue-101",
  label: "DINO-101",
  href: "https://linear.app/dino/issue/DINO-101",
};

const EMPTY_STATE: SurfaceState = {
  id: "eval-grounding",
  mode: "LOCATE",
  root: "root",
  components: { root: { id: "root", type: "Prose", props: { blocks: [{ kind: "paragraph", inline: [{ text: "placeholder" }] }] } } },
  data: {},
  provenance: {},
  revision: 0,
};

const GROUNDED_PATCHES: SurfacePatch[] = [
  { op: "updateData", path: "/issue/title", value: "Wire patch reducer to surface engine", sources: [ISSUE_101_SOURCE] },
  { op: "updateData", path: "/issue/priority", value: "High", sources: [ISSUE_101_SOURCE] },
];

const UNGROUNDED_PATCHES: SurfacePatch[] = [
  { op: "updateData", path: "/issue/title", value: "Wire patch reducer to surface engine", sources: [ISSUE_101_SOURCE] },
  // Deliberately no `sources` — the violation this check exists to catch.
  { op: "updateData", path: "/issue/priority", value: "High" },
];

function build(patches: SurfacePatch[]): SurfaceState {
  const result = applyBatch(EMPTY_STATE, patches, catalogValidator());
  if (!result.ok) throw new Error(`fixture build failed: ${result.error}`);
  return result.state;
}

export function sampleGroundedSurface(): SurfaceState {
  return build(GROUNDED_PATCHES);
}

export function sampleUngroundedSurface(): SurfaceState {
  return build(UNGROUNDED_PATCHES);
}
