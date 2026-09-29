// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import "@/ui/lib/testMatchers";
import { catalog } from "@/ui";
import { runAxeOnCatalog, summarizeByMode } from "./accessibility";

describe("runAxeOnCatalog (spec item 8, automated half)", () => {
  it("checks every catalog component and reports zero violations for each", async () => {
    const results = await runAxeOnCatalog();
    expect(results).toHaveLength(catalog.list().length);
    const withViolations = results.filter((r) => r.violationCount > 0);
    expect(withViolations, JSON.stringify(withViolations, null, 2)).toEqual([]);
  }, 20_000);

  it("summarizes coverage per mode — every mode has at least one checked component", async () => {
    const results = await runAxeOnCatalog();
    const summary = summarizeByMode(results);
    for (const s of summary) {
      expect(s.componentsChecked, `mode ${s.mode} has no catalog coverage`).toBeGreaterThan(0);
      expect(s.componentsWithViolations).toBe(0);
    }
  }, 20_000);
});
