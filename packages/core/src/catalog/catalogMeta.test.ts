import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { ComponentMeta } from "../contracts/component";
import type { SurfaceState, SurfacePatch } from "../contracts/surface";
import { applyBatch } from "../surface/reducer";
import { createCatalogMeta, createCatalogValidator } from "./catalogMeta";

type Intent = "FIND" | "PLAN" | "RESTOCK";

const a: ComponentMeta<Intent> = {
  type: "A",
  tier: 1,
  description: "a",
  modes: ["FIND", "RESTOCK"],
  propsSchema: z.object({ x: z.number() }),
};
const b: ComponentMeta<Intent> = {
  type: "B",
  tier: 2,
  description: "b",
  modes: ["PLAN"],
  propsSchema: z.object({}),
};
const chrome: ComponentMeta<Intent> = {
  type: "Chrome",
  tier: 1,
  description: "chrome — never placed by the composer",
  modes: ["FIND", "PLAN", "RESTOCK"],
  propsSchema: z.object({}),
  composable: false,
};

describe("createCatalogMeta", () => {
  it("lists every entry and looks one up by type", () => {
    const catalog = createCatalogMeta([a, b]);
    expect(catalog.list().map((m) => m.type).sort()).toEqual(["A", "B"]);
    expect(catalog.get("A")).toBe(a);
    expect(catalog.get("nope")).toBeUndefined();
  });

  it("filters by intent via forIntent", () => {
    const catalog = createCatalogMeta([a, b]);
    expect(catalog.forIntent("FIND").map((m) => m.type)).toEqual(["A"]);
    expect(catalog.forIntent("PLAN").map((m) => m.type)).toEqual(["B"]);
    expect(catalog.forIntent("RESTOCK").map((m) => m.type)).toEqual(["A"]);
  });

  it("throws eagerly on a duplicate type — fail at boot, not at first request", () => {
    expect(() => createCatalogMeta([a, { ...a }])).toThrow(/duplicate/i);
  });

  it("composable() excludes composable: false entries; everything else defaults true", () => {
    const catalog = createCatalogMeta([a, b, chrome]);
    expect(catalog.composable().map((m) => m.type).sort()).toEqual(["A", "B"]);
  });

  it("forIntent never returns a composable: false entry, for any intent it declares", () => {
    const catalog = createCatalogMeta([chrome]);
    // `chrome` declares every intent — excluded from all of them regardless.
    expect(catalog.forIntent("FIND").map((m) => m.type)).toEqual([]);
    expect(catalog.forIntent("PLAN").map((m) => m.type)).toEqual([]);
    expect(catalog.forIntent("RESTOCK").map((m) => m.type)).toEqual([]);
  });
});

describe("createCatalogValidator", () => {
  it("validates props against the catalog's propsSchema", () => {
    const validator = createCatalogValidator(createCatalogMeta([a]));
    expect(validator.validateProps("A", { x: 1 })).toEqual({ ok: true });
    expect(validator.validateProps("A", { x: "nope" }).ok).toBe(false);
  });

  it("rejects an unknown component type", () => {
    const validator = createCatalogValidator(createCatalogMeta([a]));
    const result = validator.validateProps("Unknown", {});
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/unknown component type/);
  });

  it("rejects a composable: false type exactly as it rejects an unknown type — same shape", () => {
    const validator = createCatalogValidator(createCatalogMeta([a, chrome]));
    const unknown = validator.validateProps("Unknown", {});
    const notComposable = validator.validateProps("Chrome", {});
    expect(notComposable.ok).toBe(false);
    expect(unknown.ok).toBe(false);
    // Identical shape: { ok: false, error: string } either way.
    expect(Object.keys(notComposable).sort()).toEqual(Object.keys(unknown).sort());
    expect(!notComposable.ok && typeof notComposable.error).toBe("string");
    expect(!notComposable.ok && notComposable.error).toMatch(/not composable/);
  });

  it("end to end: applyBatch rejects addComponent of a composable: false type exactly like an unknown type", () => {
    const validator = createCatalogValidator(createCatalogMeta([a, chrome]));
    const state: SurfaceState = {
      id: "s",
      mode: "FIND",
      root: "root",
      components: { root: { id: "root", type: "Root", props: {}, children: [] } },
      data: {},
      provenance: {},
      revision: 0,
    };

    const chromePatch: SurfacePatch = { op: "addComponent", id: "c", component: { id: "c", type: "Chrome", props: {} } };
    const unknownPatch: SurfacePatch = { op: "addComponent", id: "u", component: { id: "u", type: "Unknown", props: {} } };

    const chromeResult = applyBatch(state, [chromePatch], validator);
    const unknownResult = applyBatch(state, [unknownPatch], validator);

    expect(chromeResult.ok).toBe(false);
    expect(unknownResult.ok).toBe(false);
    expect(Object.keys(chromeResult).sort()).toEqual(Object.keys(unknownResult).sort());
    expect(!chromeResult.ok && chromeResult.error).toMatch(/not composable/);
  });
});
