import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { ComponentCatalog, ComponentSpec } from "@/contracts/component";
import { createCatalogValidator } from "./validator";

function fixtureCatalog(): ComponentCatalog {
  const specs: ComponentSpec[] = [
    {
      type: "MetricTile",
      tier: 1,
      description: "fixture",
      modes: ["MONITOR"],
      propsSchema: z.object({ id: z.string(), label: z.string(), value: z.union([z.number(), z.string()]) }),
      render: () => null,
    },
  ];
  return {
    list: () => specs,
    get: (type) => specs.find((s) => s.type === type),
    forMode: (mode) => specs.filter((s) => s.modes.includes(mode)),
  };
}

describe("createCatalogValidator", () => {
  const validator = createCatalogValidator(fixtureCatalog());

  it("accepts props matching the catalog schema", () => {
    expect(validator.validateProps("MetricTile", { id: "m1", label: "Open", value: 3 })).toEqual({ ok: true });
  });

  it("rejects props that fail the catalog schema", () => {
    const result = validator.validateProps("MetricTile", { id: "m1" });
    expect(result.ok).toBe(false);
  });

  it("rejects an unknown component type rather than coercing it", () => {
    const result = validator.validateProps("NotARealType", {});
    expect(result).toMatchObject({ ok: false });
  });
});
