import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { ComponentMeta } from "../contracts/component";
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
});
