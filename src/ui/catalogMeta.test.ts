import { describe, expect, it } from "vitest";
import { MODES } from "@/contracts/surface";
import { catalog } from "./catalog";
import { CATALOG_META, catalogMeta } from "./catalogMeta";

/**
 * Not really a "drift" check anymore — `catalogMeta.ts` and `catalog.ts`
 * both import the SAME `xMeta` object from each primitive's `.meta.ts` file
 * (`catalog.ts`'s `xSpec` is `{ ...xMeta, render }`), so there is only one
 * source and nothing left to drift. This asserts exactly that: the two
 * catalogs' entries share object identity on the fields that matter
 * (`propsSchema`, `manipulations`), which is only possible if neither one
 * is a copy.
 */
describe("catalogMeta matches the real catalog by construction", () => {
  it("has the same fifteen types as the real catalog, no more, no fewer", () => {
    expect(CATALOG_META.map((m) => m.type).sort()).toEqual(catalog.list().map((s) => s.type).sort());
  });

  it("has no duplicate types", () => {
    const types = CATALOG_META.map((m) => m.type);
    expect(new Set(types).size).toBe(types.length);
  });

  for (const real of catalog.list()) {
    it(`"${real.type}": propsSchema and manipulations are the SAME object as the real catalog's, not a copy`, () => {
      const meta = catalogMeta.get(real.type);
      expect(meta).toBeDefined();
      expect(meta!.propsSchema).toBe(real.propsSchema);
      expect(meta!.manipulations).toBe(real.manipulations);
      expect(meta!.description).toBe(real.description);
      expect(meta!.modes).toEqual(real.modes);
      expect(meta!.tier).toBe(real.tier);
    });
  }

  it("every mode has at least one entry, same as the real catalog", () => {
    for (const mode of MODES) {
      expect(catalogMeta.forMode(mode).length).toBe(catalog.forMode(mode).length);
    }
  });

  it("get() on an unknown type returns undefined", () => {
    expect(catalogMeta.get("DoesNotExist")).toBeUndefined();
  });
});
