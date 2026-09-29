import { describe, expect, it } from "vitest";
import { z } from "zod";
// Safe here: Vitest runs against plain Node/Vite, not Turbopack's RSC route
// handler bundling — the constraint monitorCatalogMeta.ts's doc comment
// describes is specific to Next.js Route Handlers. This file is the guard
// against the mirror drifting from the real catalog.
import { catalog } from "@/ui";
import { MONITOR_CATALOG_META, monitorCatalogMeta } from "./monitorCatalogMeta";

describe("MONITOR_CATALOG_META matches the real Tier 1 catalog", () => {
  for (const mirrored of MONITOR_CATALOG_META) {
    it(`"${mirrored.type}": description, modes and propsSchema are byte-identical to @/ui's real spec`, () => {
      const real = catalog.get(mirrored.type);
      expect(real, `"${mirrored.type}" exists in the real catalog`).toBeDefined();
      expect(mirrored.tier).toBe(real!.tier);
      expect(mirrored.description).toBe(real!.description);
      expect(mirrored.modes).toEqual(real!.modes);
      // Compare the JSON Schema each propsSchema compiles to, not object
      // identity or the Zod instance shape — this is exactly what the
      // composer's prompt (buildSystemPrompt) and the validator both
      // actually consume.
      expect(z.toJSONSchema(mirrored.propsSchema as z.ZodType)).toEqual(z.toJSONSchema(real!.propsSchema as z.ZodType));
    });
  }

  // Settings form primitives declare `modes: [ALL SIX]` in the real catalog
  // (no natural "mode" applies to a settings field) — deliberately excluded
  // from the mirror; see monitorCatalogMeta.ts's doc comment, "The
  // settings-primitive mode gap". Named explicitly here, not filtered by a
  // guessed pattern, so adding a genuinely new MONITOR primitive later
  // trips this test rather than silently passing.
  const DELIBERATELY_EXCLUDED = new Set(["SecretField", "ConnectionRow", "FolderPicker", "ModelPicker"]);

  it("mirrors every MONITOR-mode entry the real catalog has, except the settings primitives", () => {
    const realMonitorTypes = catalog
      .forMode("MONITOR")
      .map((s) => s.type)
      .filter((type) => !DELIBERATELY_EXCLUDED.has(type))
      .sort();
    const mirroredTypes = MONITOR_CATALOG_META.map((s) => s.type).sort();
    expect(mirroredTypes).toEqual(realMonitorTypes);
  });

  it("every deliberately-excluded type really is one of the all-modes settings primitives, not a real MONITOR miss", () => {
    for (const type of DELIBERATELY_EXCLUDED) {
      const real = catalog.get(type);
      expect(real, `"${type}" exists in the real catalog`).toBeDefined();
      expect(real!.modes.length, `"${type}" declares all six modes, confirming it has no real MONITOR affinity`).toBe(6);
    }
  });
});

describe("monitorCatalogMeta (the ComponentCatalog wrapper)", () => {
  it("forMode('MONITOR') returns exactly the mirrored specs", () => {
    expect(monitorCatalogMeta.forMode("MONITOR").map((s) => s.type).sort()).toEqual(
      MONITOR_CATALOG_META.map((s) => s.type).sort(),
    );
  });

  it("get() on an unmirrored type (a non-MONITOR primitive, e.g. AttributeMatrix) returns undefined, not a stale guess", () => {
    expect(monitorCatalogMeta.get("AttributeMatrix")).toBeUndefined();
  });

  it("get() on a deliberately-excluded settings primitive also returns undefined — never offered to the composer", () => {
    expect(monitorCatalogMeta.get("SecretField")).toBeUndefined();
  });
});
