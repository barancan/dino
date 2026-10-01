import { describe, expect, it } from "vitest";
import type { SurfacePatch, SurfaceState } from "@dino/core";
import { checkGrounding, summarizeGrounding } from "./grounding";

type I = "FIND";

function state(provenance: SurfaceState<I>["provenance"]): SurfaceState<I> {
  return { id: "s", mode: "FIND", root: "root", components: {}, data: {}, provenance, revision: 0 };
}

describe("checkGrounding", () => {
  it("a fresh updateData with sources is grounded", () => {
    const patches: SurfacePatch<I>[] = [
      { op: "updateData", path: "/records/pantry/a", value: { qty: 1 }, sources: [{ sourceId: "search_pantry", recordId: "a", label: "A" }] },
    ];
    expect(checkGrounding(null, patches)).toEqual([]);
  });

  it("a fresh updateData with NO sources and no prior provenance is a violation", () => {
    const patches: SurfacePatch<I>[] = [{ op: "updateData", path: "/records/pantry/a", value: { qty: 1 } }];
    const violations = checkGrounding(null, patches);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.path).toBe("/records/pantry/a");
  });

  it("an updateData with absent sources against a path that ALREADY had provenance is fine (an amend to a traced value)", () => {
    const prior = state({ "/records/pantry/a": [{ sourceId: "search_pantry", recordId: "a", label: "A" }] });
    const patches: SurfacePatch<I>[] = [{ op: "updateData", path: "/records/pantry/a", value: { qty: 2 } }];
    expect(checkGrounding(prior, patches)).toEqual([]);
  });

  it("an explicit sources: null clear is the developer's own choice, not a violation", () => {
    const prior = state({ "/records/pantry/a": [{ sourceId: "search_pantry", recordId: "a", label: "A" }] });
    const patches: SurfacePatch<I>[] = [{ op: "updateData", path: "/records/pantry/a", value: null, sources: null }];
    expect(checkGrounding(prior, patches)).toEqual([]);
  });

  it("non-updateData ops are never checked for grounding", () => {
    const patches: SurfacePatch<I>[] = [{ op: "removeComponent", id: "x" }];
    expect(checkGrounding(null, patches)).toEqual([]);
  });
});

describe("summarizeGrounding", () => {
  it("ok is true only when every turn's violation list is empty", () => {
    expect(summarizeGrounding([[], []]).ok).toBe(true);
    expect(summarizeGrounding([[], [{ path: "/x", detail: "d" }]]).ok).toBe(false);
  });
});
