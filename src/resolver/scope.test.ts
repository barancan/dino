import { describe, expect, it } from "vitest";
import type { SurfaceState } from "@/contracts/surface";
import { deriveScopeCandidates, NO_SCOPE } from "./scope";

describe("deriveScopeCandidates", () => {
  it("returns only the sentinel when there is no state", () => {
    expect(deriveScopeCandidates(null)).toEqual([NO_SCOPE]);
  });

  it("returns only the sentinel when provenance is empty", () => {
    const state: SurfaceState = {
      id: "s",
      mode: "MONITOR",
      root: "root",
      components: {},
      data: {},
      provenance: {},
      revision: 0,
    };
    expect(deriveScopeCandidates(state)).toEqual([NO_SCOPE]);
  });

  it("ranks pack ids by reference count, most-referenced first, sentinel last", () => {
    const state: SurfaceState = {
      id: "s",
      mode: "MONITOR",
      root: "root",
      components: {},
      data: {},
      provenance: {
        "/a": [
          { packId: "linear", recordId: "1", label: "a" },
          { packId: "linear", recordId: "2", label: "b" },
        ],
        "/b": [{ packId: "docs", recordId: "3", label: "c" }],
      },
      revision: 0,
    };
    expect(deriveScopeCandidates(state)).toEqual(["linear", "docs", NO_SCOPE]);
  });
});
