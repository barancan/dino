import { describe, expect, it } from "vitest";
import type { AttentionItem, DataRecord } from "@/contracts/pack";
import { buildMonitorColdStart, ATTENTION_ID, ROOT_ID } from "./monitorColdStart";

function record(id: string): DataRecord {
  return {
    id,
    packId: "linear",
    kind: "issue",
    title: `Issue ${id}`,
    updatedAt: "2026-09-01T00:00:00Z",
    fields: { stateName: "In Progress" },
    source: { packId: "linear", recordId: id, label: `Issue ${id}`, href: `https://linear.app/issue/${id}` },
  };
}

function attentionItem(id: string): AttentionItem {
  return { record: record(id), rules: ["assigned", "stale_in_progress"], rank: 10, since: "2026-09-25T00:00:00Z" };
}

describe("buildMonitorColdStart", () => {
  it("never returns a blank surface — root always has content, even with zero attention items", () => {
    const state = buildMonitorColdStart("s1", [], new Date("2026-09-30T12:00:00Z"));
    expect(state.mode).toBe("MONITOR");
    expect(state.root).toBe(ROOT_ID);
    expect(state.components[ROOT_ID]).toBeDefined();
    expect(state.components[ATTENTION_ID]?.type).toBe("RecordList");
    expect(state.revision).toBe(0);
  });

  it("every attention item's underlying record is written to data with provenance — no unsourced value", () => {
    const items = [attentionItem("a1"), attentionItem("a2")];
    const state = buildMonitorColdStart("s1", items, new Date("2026-09-30T12:00:00Z"));

    for (const item of items) {
      const path = `/packs/linear/records/${item.record.id}`;
      expect(state.provenance[path]).toEqual([item.record.source]);
      const packs = state.data as { packs?: { linear?: { records?: Record<string, unknown> } } };
      expect(packs.packs?.linear?.records?.[item.record.id]).toEqual(item.record);
    }
  });

  it("root references the attention queue and every status metric as children", () => {
    const state = buildMonitorColdStart("s1", [attentionItem("a1")], new Date());
    const root = state.components[ROOT_ID]!;
    expect(root.children).toContain(ATTENTION_ID);
    expect(root.children!.length).toBeGreaterThan(1); // attention + at least one metric
  });

  it("is a valid SurfaceState — round-trips through serialize/deserialize without throwing", async () => {
    const { serialize, deserialize } = await import("@/surface");
    const state = buildMonitorColdStart("s1", [attentionItem("a1")], new Date());
    expect(deserialize(serialize(state))).toEqual(state);
  });
});
