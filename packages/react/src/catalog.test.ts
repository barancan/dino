import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createReactCatalog, type ComponentSpec } from "./catalog";

type Intent = "FIND" | "PLAN";

const spec: ComponentSpec<Intent> = {
  type: "A",
  tier: 1,
  description: "a",
  modes: ["FIND"],
  propsSchema: z.object({}),
  render: () => null,
};

describe("createReactCatalog", () => {
  it("lists, looks up, and filters by intent, carrying render", () => {
    const catalog = createReactCatalog([spec]);
    expect(catalog.list()).toEqual([spec]);
    expect(catalog.get("A")?.render).toBe(spec.render);
    expect(catalog.forIntent("FIND")).toEqual([spec]);
    expect(catalog.forIntent("PLAN")).toEqual([]);
  });

  it("throws eagerly on a duplicate type", () => {
    expect(() => createReactCatalog([spec, { ...spec }])).toThrow(/duplicate/i);
  });
});
