import { describe, expect, it } from "vitest";
import { composeToolInputSchema, composeToolJsonSchema, patchWireSchema, toSurfacePatch } from "./patchSchema";

describe("composeToolJsonSchema", () => {
  it("is strict: every object schema has additionalProperties:false and required lists every property", () => {
    function walk(node: unknown): void {
      if (Array.isArray(node)) {
        for (const n of node) walk(n);
        return;
      }
      if (node === null || typeof node !== "object") return;
      const obj = node as Record<string, unknown>;
      if (obj.type === "object" && obj.properties && typeof obj.properties === "object") {
        expect(obj.additionalProperties).toBe(false);
        const keys = Object.keys(obj.properties as Record<string, unknown>);
        expect(obj.required).toEqual(keys);
      }
      for (const value of Object.values(obj)) walk(value);
    }
    walk(composeToolJsonSchema);
  });

  it("has a oneOf branch per SurfacePatch op with a const discriminator", () => {
    const patches = (composeToolJsonSchema as { properties: { patches: { items: { oneOf: Array<{ properties: { op: { const: string } } }> } } } })
      .properties.patches.items.oneOf;
    const ops = patches.map((p) => p.properties.op.const).sort();
    expect(ops).toEqual(["addComponent", "moveComponent", "removeComponent", "setMode", "updateData", "updateProps"].sort());
  });
});

describe("toSurfacePatch", () => {
  it("drops null optional fields back to absent (addComponent)", () => {
    const wire = patchWireSchema.parse({
      op: "addComponent",
      id: "c1",
      component: { id: "c1", type: "Prose", props: {}, children: null, slot: null, provisional: null },
      parent: null,
      index: null,
    });
    const patch = toSurfacePatch(wire);
    expect(patch).toEqual({ op: "addComponent", id: "c1", component: { id: "c1", type: "Prose", props: {} } });
    expect(patch.op === "addComponent" && "parent" in patch).toBe(false);
    expect(patch.op === "addComponent" && "index" in patch).toBe(false);
  });

  it("preserves non-null optional fields (addComponent with parent/index/slot)", () => {
    const wire = patchWireSchema.parse({
      op: "addComponent",
      id: "c2",
      component: { id: "c2", type: "MetricTile", props: { id: "c2", label: "x", value: 1 }, children: null, slot: "status", provisional: null },
      parent: "root",
      index: 0,
    });
    const patch = toSurfacePatch(wire);
    expect(patch).toMatchObject({ op: "addComponent", parent: "root", index: 0, component: { slot: "status" } });
  });

  it("round-trips updateData with sources: null -> clears, an array -> sets", () => {
    const clearing = toSurfacePatch(
      patchWireSchema.parse({ op: "updateData", path: "/a", value: 1, sources: null }),
    );
    expect(clearing).toEqual({ op: "updateData", path: "/a", value: 1, sources: null });

    const sourced = toSurfacePatch(
      patchWireSchema.parse({
        op: "updateData",
        path: "/a",
        value: 1,
        sources: [{ packId: "linear", recordId: "r1", label: "Issue 1", href: null }],
      }),
    );
    expect(sourced).toEqual({
      op: "updateData",
      path: "/a",
      value: 1,
      sources: [{ packId: "linear", recordId: "r1", label: "Issue 1" }],
    });
  });

  it("round-trips setMode and removeComponent", () => {
    expect(toSurfacePatch(patchWireSchema.parse({ op: "setMode", mode: "MONITOR" }))).toEqual({
      op: "setMode",
      mode: "MONITOR",
    });
    expect(toSurfacePatch(patchWireSchema.parse({ op: "removeComponent", id: "c1" }))).toEqual({
      op: "removeComponent",
      id: "c1",
    });
  });

  it("rejects a patch shape that isn't one of the six ops", () => {
    expect(() => patchWireSchema.parse({ op: "notAnOp" })).toThrow();
  });
});

describe("composeToolInputSchema", () => {
  it("requires at least one patch", () => {
    expect(composeToolInputSchema.safeParse({ patches: [] }).success).toBe(false);
  });
});
