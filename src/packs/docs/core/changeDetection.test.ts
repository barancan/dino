import { describe, expect, it } from "vitest";
import { ChangeTracker, diffRecordsToChange, recordDataPath } from "./changeDetection";
import type { DataRecord } from "@/contracts/pack";

function record(id: string, updatedAt: string, title = `Record ${id}`): DataRecord {
  return {
    id,
    packId: "docs",
    kind: "document",
    title,
    updatedAt,
    fields: {},
    source: { packId: "docs", recordId: id, label: title },
  };
}

describe("diffRecordsToChange (docs)", () => {
  it("emits only the changed record on a subsequent diff, never the whole set", () => {
    const previous = new Map([
      ["a", record("a", "t1")],
      ["b", record("b", "t2")],
    ]);
    const next = [record("a", "t1"), record("b", "t2-changed")];
    const change = diffRecordsToChange("docs", previous, next, "now");
    expect(change.recordIds).toEqual(["b"]);
  });

  it("flags a deleted document rather than dropping it", () => {
    const previous = new Map([["a", record("a", "t1")]]);
    const change = diffRecordsToChange("docs", previous, [], "deleted-at");
    const patch = change.patches[0];
    expect(patch?.op).toBe("updateData");
    if (patch?.op === "updateData") {
      expect((patch.value as DataRecord).fields.deletedAt).toBe("deleted-at");
    }
  });

  it("uses the shared canonical data path convention", () => {
    expect(recordDataPath("docs", "Notes/plan.md")).toBe("/packs/docs/records/Notes/plan.md");
  });
});

describe("ChangeTracker (docs)", () => {
  it("only reports deltas after the initial baseline sync", () => {
    const tracker = new ChangeTracker("docs");
    tracker.next([record("a", "t1")], "t0");
    const second = tracker.next([record("a", "t1")], "t1");
    expect(second.recordIds).toEqual([]);
    const third = tracker.next([record("a", "t1-changed")], "t2");
    expect(third.recordIds).toEqual(["a"]);
  });
});
