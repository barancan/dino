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

  it("composable()/forIntent exclude composable: false entries — mirrors @dino/core's CatalogMeta (M4)", () => {
    const chrome: ComponentSpec<Intent> = { ...spec, type: "Chrome", modes: ["FIND", "PLAN"], composable: false };
    const catalog = createReactCatalog([spec, chrome]);
    expect(catalog.composable().map((s) => s.type)).toEqual(["A"]);
    expect(catalog.forIntent("FIND").map((s) => s.type)).toEqual(["A"]);
    // `get` still resolves chrome — rendering an already-placed chrome
    // component (e.g. from coldStart) must keep working.
    expect(catalog.get("Chrome")?.type).toBe("Chrome");
  });
});
