import { describe, expect, it } from "vitest";
import type { SurfaceState } from "../../contracts/surface";
import { buildProjection, projectionByteSize, PROJECTION_BYTE_BUDGET } from "./projection";

type Intent = "FIND" | "PLAN" | "RESTOCK";

function state(): SurfaceState<Intent> {
  return {
    id: "s1",
    mode: "FIND",
    root: "root",
    components: { root: { id: "root", type: "RecordList", props: {} } },
    data: {},
    provenance: {
      "/records/pantry/item-1": [{ sourceId: "search_pantry", recordId: "item-1", label: "Paprika" }],
      "/records/pantry/item-2": [{ sourceId: "search_pantry", recordId: "item-2", label: "Cumin" }],
    },
    revision: 1,
  };
}

describe("buildProjection", () => {
  it("carries the utterance text as event", () => {
    const p = buildProjection({ kind: "utterance", text: "do we have paprika", at: "t" }, null, []);
    expect(p.event).toBe("do we have paprika");
    expect(p.surfaceMode).toBeNull();
  });

  it("prefers a manipulation's description over a generic sentence", () => {
    const p = buildProjection(
      { kind: "manipulation", componentId: "c1", action: "filter", payload: { days: 7 }, description: "Filtered to items expiring within 7 days", at: "t" },
      null,
      [],
    );
    expect(p.event).toBe("Filtered to items expiring within 7 days");
  });

  it("derives the active scope from the most-referenced sourceId in provenance", () => {
    const p = buildProjection({ kind: "ambient", trigger: "data-change", at: "t" }, state(), []);
    expect(p.activeScope).toBe("search_pantry");
    expect(p.componentTypes).toEqual(["RecordList"]);
  });

  it("caps recentIntents to the last 3", () => {
    const p = buildProjection({ kind: "utterance", text: "x", at: "t" }, null, ["FIND", "PLAN", "RESTOCK", "FIND"] as Intent[]);
    expect(p.recentIntents).toEqual(["PLAN", "RESTOCK", "FIND"]);
  });

  it("stays within the projection byte budget for a realistic surface", () => {
    expect(projectionByteSize(buildProjection({ kind: "utterance", text: "do we have paprika", at: "t" }, state(), []))).toBeLessThan(
      PROJECTION_BYTE_BUDGET,
    );
  });
});
