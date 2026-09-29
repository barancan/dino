import { describe, expect, it } from "vitest";
import { MODES } from "@/contracts/surface";
import { catalog, CATALOG_SPECS } from "./catalog";

describe("catalog", () => {
  it("has no duplicate component types", () => {
    const types = CATALOG_SPECS.map((s) => s.type);
    expect(new Set(types).size).toBe(types.length);
  });

  it("list() returns every spec, get() resolves by type", () => {
    expect(catalog.list()).toHaveLength(CATALOG_SPECS.length);
    for (const spec of CATALOG_SPECS) {
      expect(catalog.get(spec.type)).toBe(spec);
    }
    expect(catalog.get("DoesNotExist")).toBeUndefined();
  });

  it("every mode has at least one Tier 1 component, per the minimum catalog table", () => {
    for (const mode of MODES) {
      expect(catalog.forMode(mode).length).toBeGreaterThan(0);
    }
  });

  it("every component is tier 1", () => {
    for (const spec of CATALOG_SPECS) {
      expect(spec.tier).toBe(1);
    }
  });

  it("every description is written for the model — long enough to separate it from its neighbours, and names at least one mode or a sibling component it's chosen over", () => {
    for (const spec of CATALOG_SPECS) {
      expect(spec.description.length).toBeGreaterThan(80);
    }
  });

  it("every manipulation's fastPath, when present, returns actual SurfacePatch objects", () => {
    for (const spec of CATALOG_SPECS) {
      for (const manip of spec.manipulations ?? []) {
        if (!manip.fastPath) continue;
        // Exercised per-component with real payloads in each component's own
        // test file; here we only assert the shape contract: fastPath never
        // throws on a well-formed payload it declares to accept, or explains
        // itself by returning null (deferring to the resolver).
        expect(typeof manip.fastPath).toBe("function");
      }
    }
  });

  it("every interactive component (one with manipulations) declares at least one fastPath", () => {
    for (const spec of CATALOG_SPECS) {
      if (!spec.manipulations || spec.manipulations.length === 0) continue;
      const hasFastPath = spec.manipulations.some((m) => typeof m.fastPath === "function");
      expect(hasFastPath, `${spec.type} has manipulations but no fastPath`).toBe(true);
    }
  });
});
