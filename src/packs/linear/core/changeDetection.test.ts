import { describe, expect, it } from "vitest";
import { ChangeTracker, diffRecordsToChange, recordDataPath } from "./changeDetection";
import type { DataRecord } from "@/contracts/pack";

function record(id: string, updatedAt: string, title = `Record ${id}`): DataRecord {
  return {
    id,
    packId: "linear",
    kind: "issue",
    title,
    updatedAt,
    fields: {},
    source: { packId: "linear", recordId: id, label: title },
  };
}

describe("diffRecordsToChange", () => {
  it("emits every record as changed on the very first snapshot (nothing has been seen yet)", () => {
    const change = diffRecordsToChange("linear", new Map(), [record("1", "t1"), record("2", "t2")], "now");
    expect(change.recordIds.sort()).toEqual(["1", "2"]);
    expect(change.patches).toHaveLength(2);
  });

  it("emits ONLY the record that changed, not the whole set, on a subsequent diff", () => {
    const previous = new Map([
      ["1", record("1", "t1")],
      ["2", record("2", "t2")],
    ]);
    const next = [record("1", "t1"), record("2", "t2-updated", "Record 2 (renamed)")];
    const change = diffRecordsToChange("linear", previous, next, "now2");

    expect(change.recordIds).toEqual(["2"]);
    expect(change.patches).toHaveLength(1);
    expect(change.patches[0]).toEqual({
      op: "updateData",
      path: recordDataPath("linear", "2"),
      value: next[1],
    });
  });

  it("emits nothing when nothing changed", () => {
    const previous = new Map([["1", record("1", "t1")]]);
    const change = diffRecordsToChange("linear", previous, [record("1", "t1")], "now");
    expect(change.recordIds).toEqual([]);
    expect(change.patches).toEqual([]);
  });

  it("flags a removed record as deleted rather than dropping it silently", () => {
    const previous = new Map([["1", record("1", "t1")]]);
    const change = diffRecordsToChange("linear", previous, [], "deleted-at");
    expect(change.recordIds).toEqual(["1"]);
    const patch = change.patches[0];
    expect(patch?.op).toBe("updateData");
    if (patch?.op === "updateData") {
      const value = patch.value as DataRecord;
      expect(value.fields.deletedAt).toBe("deleted-at");
      expect(value.id).toBe("1");
    }
  });
});

describe("ChangeTracker", () => {
  it("emits only deltas across successive polls", () => {
    const tracker = new ChangeTracker("linear");

    const first = tracker.next([record("1", "t1"), record("2", "t2")], "t0");
    expect(first.recordIds.sort()).toEqual(["1", "2"]); // baseline sync

    const second = tracker.next([record("1", "t1"), record("2", "t2")], "t1");
    expect(second.recordIds).toEqual([]); // nothing moved

    const third = tracker.next([record("1", "t1-changed"), record("2", "t2")], "t2");
    expect(third.recordIds).toEqual(["1"]); // only the delta, never the whole set
  });
});
