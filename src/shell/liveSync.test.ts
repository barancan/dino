import { describe, expect, it } from "vitest";
import type { AttentionItem, DataRecord } from "@/contracts/pack";
import { attentionSyncPatches } from "./liveSync";
import { ATTENTION_ID } from "./monitorColdStart";

function record(id: string, updatedAt = "2026-09-01T00:00:00Z"): DataRecord {
  return {
    id,
    packId: "linear",
    kind: "issue",
    title: `Issue ${id}`,
    updatedAt,
    fields: { stateName: "In Progress" },
    source: { packId: "linear", recordId: id, label: `Issue ${id}` },
  };
}

function item(id: string, updatedAt?: string): AttentionItem {
  return { record: record(id, updatedAt), rules: ["assigned"], rank: 5, since: "2026-09-25T00:00:00Z" };
}

const NOW = new Date("2026-09-30T12:00:00Z");

describe("attentionSyncPatches", () => {
  it("returns no patches when nothing changed", () => {
    const items = [item("a1")];
    expect(attentionSyncPatches(items, items, NOW)).toEqual([]);
  });

  it("emits an updateData patch with sources for every item that changed", () => {
    const previous = [item("a1")];
    const next = [item("a1", "2026-09-30T00:00:00Z")]; // updatedAt changed
    const patches = attentionSyncPatches(previous, next, NOW);

    const dataPatch = patches.find((p) => p.op === "updateData");
    expect(dataPatch).toMatchObject({ op: "updateData", path: "/packs/linear/records/a1", sources: [{ packId: "linear", recordId: "a1" }] });
  });

  it("rebuilds the RecordList records prop with changed:true only on the rows that moved", () => {
    const previous = [item("a1"), item("a2")];
    const next = [item("a1", "2026-09-30T00:00:00Z"), item("a2")];
    const patches = attentionSyncPatches(previous, next, NOW);

    const propsPatch = patches.find((p) => p.op === "updateProps" && p.id === ATTENTION_ID);
    expect(propsPatch).toBeDefined();
    const records = (propsPatch as unknown as { props: { records: Array<{ id: string; changed?: boolean }> } }).props.records;
    expect(records.find((r) => r.id === "a1")?.changed).toBe(true);
    expect(records.find((r) => r.id === "a2")?.changed).toBeFalsy();
  });

  it("a resolved item (present before, gone now) is removed from the rendered list without a deleted flag", () => {
    const previous = [item("a1"), item("a2")];
    const next = [item("a1")];
    const patches = attentionSyncPatches(previous, next, NOW);
    const propsPatch = patches.find((p) => p.op === "updateProps" && p.id === ATTENTION_ID);
    const records = (propsPatch as unknown as { props: { records: Array<{ id: string }> } }).props.records;
    expect(records.map((r) => r.id)).toEqual(["a1"]);
  });

  it("also updates the status rollup MetricTile props when anything changed", () => {
    const previous = [item("a1")];
    const next = [item("a1"), item("a2")];
    const patches = attentionSyncPatches(previous, next, NOW);
    const metricPatches = patches.filter((p) => p.op === "updateProps" && p.id !== ATTENTION_ID);
    expect(metricPatches.length).toBeGreaterThan(0);
  });
});
