import type { ReactElement } from "react";
import { render } from "@testing-library/react";
import axe from "axe-core";
import type { ComponentCatalog } from "@/contracts/component";
import type { Mode } from "@/contracts/surface";
import { catalog as realCatalog } from "@/ui";
import { noopRenderContext } from "@/ui";
import { samplePropsFor } from "./sample-props";

/**
 * Spec item 8: "automated axe per mode... automated audits are known to
 * pass pages that fail real users." This is the automated half — every
 * Tier 1 catalog primitive, rendered with real props through its real
 * `ComponentSpec.render`, checked with the same `axe-core` package (and the
 * same `axe.run(container)` call) each primitive's own unit test already
 * uses individually (see `src/ui/primitives/RecordList.test.tsx`). This
 * module's addition is the CATALOG-LEVEL rollup Agent C's per-component
 * tests don't produce: a per-mode summary, run as one eval instead of
 * fifteen separate files. `evals/screenreader-checklist.md` is the
 * documented manual half the spec also requires — automated audits alone
 * are the thing this item explicitly warns against trusting.
 */
export interface CatalogAxeResult {
  type: string;
  modes: Mode[];
  violationCount: number;
  violationIds: string[];
}

export async function runAxeOnCatalog(catalog: ComponentCatalog = realCatalog): Promise<CatalogAxeResult[]> {
  const specs = catalog.list();
  const out: CatalogAxeResult[] = [];
  // Sequential, not Promise.all: axe-core's `run` is a singleton — a second
  // concurrent call throws "Axe is already running."
  for (const spec of specs) {
    const node = spec.render(samplePropsFor(spec.type), noopRenderContext());
    const { container } = render(node as ReactElement);
    // eslint-disable-next-line no-await-in-loop -- axe-core cannot run concurrently, see above
    const results = await axe.run(container);
    out.push({
      type: spec.type,
      modes: spec.modes,
      violationCount: results.violations.length,
      violationIds: results.violations.map((v) => v.id),
    });
  }
  return out;
}

export interface ModeAxeSummary {
  mode: Mode;
  componentsChecked: number;
  componentsWithViolations: number;
}

export function summarizeByMode(results: readonly CatalogAxeResult[]): ModeAxeSummary[] {
  const modes: Mode[] = ["LOCATE", "MONITOR", "INVESTIGATE", "COMPARE", "SYNTHESIZE", "DRAFT"];
  return modes.map((mode) => {
    const inMode = results.filter((r) => r.modes.includes(mode));
    return {
      mode,
      componentsChecked: inMode.length,
      componentsWithViolations: inMode.filter((r) => r.violationCount > 0).length,
    };
  });
}
