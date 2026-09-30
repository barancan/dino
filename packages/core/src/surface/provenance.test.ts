import { describe, expect, it } from "vitest";
import type { SurfaceState } from "../contracts/surface";
import { orphanedProvenancePaths, unsourcedDataPaths } from "./provenance";

function state(overrides: Partial<SurfaceState> = {}): SurfaceState {
  return {
    id: "s",
    mode: "LOCATE",
    root: "root",
    components: { root: { id: "root", type: "panel", props: {} } },
    data: {},
    provenance: {},
    revision: 0,
    ...overrides,
  };
}

describe("unsourcedDataPaths", () => {
  it("flags leaf paths with no provenance entry", () => {
    const s = state({ data: { cohorts: { churned: { count: 12 } }, notes: "hi" } });
    expect(unsourcedDataPaths(s).sort()).toEqual(["/cohorts/churned/count", "/notes"]);
  });

  it("does not flag a path with a non-empty provenance entry", () => {
    const s = state({
      data: { notes: "hi" },
      provenance: { "/notes": [{ sourceId: "p", recordId: "r", label: "L" }] },
    });
    expect(unsourcedDataPaths(s)).toEqual([]);
  });

  it("flags a path whose provenance entry is an empty array", () => {
    const s = state({ data: { notes: "hi" }, provenance: { "/notes": [] } });
    expect(unsourcedDataPaths(s)).toEqual(["/notes"]);
  });
});

describe("orphanedProvenancePaths", () => {
  it("flags provenance entries with no live data", () => {
    const s = state({
      data: { notes: "hi" },
      provenance: {
        "/notes": [{ sourceId: "p", recordId: "r", label: "L" }],
        "/gone": [{ sourceId: "p", recordId: "r2", label: "L2" }],
      },
    });
    expect(orphanedProvenancePaths(s)).toEqual(["/gone"]);
  });
});
