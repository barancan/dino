import { describe, expect, it } from "vitest";
import { defineIntents } from "../../contracts/intent";
import { composeToolInputSchemaFor, composeToolJsonSchemaFor, patchWireSchemaFor, toSurfacePatch } from "./patchSchema";

const intents = defineIntents({ FIND: "find", PLAN: "plan", RESTOCK: "restock" });

describe("patchWireSchemaFor / toSurfacePatch", () => {
  it("round-trips addComponent through the wire's null-means-absent convention", () => {
    const wire = patchWireSchemaFor(intents.schema).parse({
      op: "addComponent",
      id: "c1",
      component: { id: "c1", type: "RecordList", props: {}, children: null, slot: null, provisional: null },
      parent: null,
      index: null,
    });
    const patch = toSurfacePatch(wire);
    expect(patch).toEqual({ op: "addComponent", id: "c1", component: { id: "c1", type: "RecordList", props: {} } });
    expect("parent" in patch).toBe(false);
  });

  it("round-trips updateData with sources set and cleared", () => {
    const withSources = toSurfacePatch(
      patchWireSchemaFor(intents.schema).parse({
        op: "updateData",
        path: "/x",
        value: 1,
        sources: [{ sourceId: "t", recordId: "r", label: "L", href: null }],
      }),
    );
    expect(withSources).toEqual({ op: "updateData", path: "/x", value: 1, sources: [{ sourceId: "t", recordId: "r", label: "L" }] });

    const cleared = toSurfacePatch(patchWireSchemaFor(intents.schema).parse({ op: "updateData", path: "/x", value: 1, sources: null }));
    expect(cleared).toEqual({ op: "updateData", path: "/x", value: 1, sources: null });
  });

  it("narrows setMode.mode to the developer's intent taxonomy", () => {
    expect(() => patchWireSchemaFor(intents.schema).parse({ op: "setMode", mode: "NOPE" })).toThrow();
    expect(patchWireSchemaFor(intents.schema).parse({ op: "setMode", mode: "PLAN" }).op).toBe("setMode");
  });
});

describe("composeToolJsonSchemaFor", () => {
  it("produces a strict-compatible schema with no minItems", () => {
    const json = JSON.stringify(composeToolJsonSchemaFor(intents.schema));
    expect(json).not.toContain("minItems");
  });

  it("round-trips through composeToolInputSchemaFor with at least one patch required at the zod level", () => {
    const schema = composeToolInputSchemaFor(intents.schema);
    expect(() => schema.parse({ patches: [] })).toThrow();
    expect(
      schema.parse({ patches: [{ op: "setMode", mode: "FIND" }] }).patches,
    ).toHaveLength(1);
  });
});
