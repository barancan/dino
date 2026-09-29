// @vitest-environment jsdom
// jsdom, not node: `generateReport` runs the accessibility stage (item 8),
// which renders every catalog component through @testing-library/react and
// axe-core — both need a DOM. Every other stage in this file is plain
// Node-safe TS and doesn't care which environment it runs under.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatReportMarkdown, generateReport } from "./lib/report";

/**
 * This is `npm run eval` today (see `evals/README.md` for why that script
 * isn't wired into the root `package.json` yet). It builds the full report
 * `Docs/04-implementation-spec.md`'s "Done when" line describes — turns-to-
 * decision-ready against the baseline, the confidence curve, per-turn/
 * per-episode rates, the latency table, the tier split, breadth, and the
 * model comparison plan — and writes it to `evals/reports/` so it can be
 * read without re-running. It also asserts the report's own structure is
 * sound, so a future regression here (an empty corpus, a crashed stage)
 * fails CI instead of silently shipping an empty report.
 */
describe("npm run eval", () => {
  it("generates the full report, writes it to evals/reports/, and every section is structurally present", async () => {
    const report = await generateReport();

    // Structural sanity — not a claim about the underlying product numbers,
    // several of which are honestly empty/blocked (see report.gaps).
    expect(report.turnsToDecisionReady.episodes.length).toBeGreaterThan(0);
    expect(report.confidenceCurve.corpusSize).toBeGreaterThanOrEqual(200);
    expect(report.latency.stages.length).toBe(4);
    expect(report.tiering.total).toBeGreaterThan(0);
    expect(report.breadth.requiredCategoriesCovered).toBe(true);
    expect(report.degradation.length).toBeGreaterThan(0);
    expect(report.accessibility.results.length).toBeGreaterThan(0);
    expect(report.gaps.length).toBeGreaterThan(0);

    const outDir = path.join(import.meta.dirname, "reports");
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "latest.json"), JSON.stringify(report, null, 2));
    const markdown = formatReportMarkdown(report);
    fs.writeFileSync(path.join(outDir, "latest.md"), markdown);

    expect(markdown).toContain("# dino eval report");
    expect(markdown).toContain("## 0. Turns-to-decision-ready");
    expect(markdown).toContain("## 1. Confidence-vs-accuracy curve");
    expect(markdown).toContain("## Gaps");

    // eslint-disable-next-line no-console -- this IS the report's console summary
    console.log(`\neval report written to evals/reports/latest.{json,md}\n`);
  }, 30_000);
});
