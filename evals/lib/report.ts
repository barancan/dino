import { UTTERANCE_CORPUS } from "../corpus/utterances";
import { PM_TASKS, REQUIRED_CATEGORIES, type TaskCategory } from "../corpus/tasks";
import { HAND_DONE_BASELINES, summarizeBaselines, type BaselineSummary, type BaselineEntry } from "../corpus/baselines";
import { selectCredentialSource, type CredentialSourceLabel } from "./credential-sources";
import { runCorpus, failureBreakdown } from "./resolver-harness";
import { buildCurve, confusionPair, overallAccuracy, recommendThresholds, toClassifiedItems, type ConfidenceBucket, type ConfusionReport, type ThresholdRecommendation } from "./confidence-curve";
import { runAllEpisodes, aggregateEpisodes, type EpisodeResult, type EpisodeAggregate } from "./episode-runner";
import { measureManipulationToPatch, measureResolutionLatency, unmeasurableStage, type StageLatency } from "./latency";
import { aggregateTierSplits, tierSplit, type TierSplit } from "./tiering";
import { runAllDegradationCases, type DegradationResult } from "./degradation";
import { checkGrounding, sampleGroundedSurface, sampleUngroundedSurface, type GroundingReport } from "./grounding";
import { runAxeOnCatalog, summarizeByMode, type CatalogAxeResult, type ModeAxeSummary } from "./accessibility";
import { planComparison, type ComparisonPlan } from "./model-comparison";

/**
 * Assembles the full eval report, in the order `Docs/04-implementation-spec.md`'s
 * "Done when" line for Agent H names it: "leading with turns-to-action
 * against the baseline, followed by the confidence curve, per-turn and
 * per-episode rates, the latency table, the tier split, breadth and the
 * model comparison." This is the function `npm run eval` should call — see
 * `evals/README.md` for why that script isn't wired in `package.json` yet.
 */
export interface Report {
  generatedAt: string;
  credential: { label: CredentialSourceLabel; live: boolean };

  turnsToDecisionReady: {
    note: string;
    episodes: EpisodeResult[];
    aggregate: EpisodeAggregate;
    baselines: BaselineEntry[];
    baselineSummary: BaselineSummary;
  };

  confidenceCurve: {
    note: string;
    corpusSize: number;
    failureBreakdown: Record<string, number>;
    classifiedCount: number;
    overallAccuracy: number | null;
    buckets: ConfidenceBucket[];
    thresholdRecommendation: ThresholdRecommendation;
    investigateCompareConfusion: ConfusionReport;
  };

  latency: { stages: StageLatency[] };

  tiering: TierSplit;

  breadth: { categories: Record<string, number>; totalTasks: number; requiredCategoriesCovered: boolean };

  modelComparison: { plan: ComparisonPlan; note: string };

  degradation: DegradationResult[];

  grounding: { grounded: GroundingReport; ungrounded: GroundingReport };

  accessibility: { results: CatalogAxeResult[]; byMode: ModeAxeSummary[] };

  /** Every place this report's numbers are a harness self-test or blocked
   *  on an unmerged package, collected in one place — see the final report
   *  for the narrative version of this list. */
  gaps: string[];
}

export async function generateReport(): Promise<Report> {
  const credentialSource = selectCredentialSource();

  const corpusResults = await runCorpus(UTTERANCE_CORPUS, { credentialStore: credentialSource.store });
  const classified = toClassifiedItems(corpusResults);
  const buckets = buildCurve(classified);

  const episodes = await runAllEpisodes(PM_TASKS, credentialSource.store);
  const tierSplits = episodes.map((e) => tierSplit(e.finalState));

  const resolutionLatency = await measureResolutionLatency(UTTERANCE_CORPUS.slice(0, 20), credentialSource);
  const manipulationLatency = measureManipulationToPatch(200);

  const degradation = await runAllDegradationCases();

  const accessibilityResults = await runAxeOnCatalog();

  const breadthCategories: Record<string, number> = {};
  for (const task of PM_TASKS) breadthCategories[task.category] = (breadthCategories[task.category] ?? 0) + 1;

  return {
    generatedAt: new Date().toISOString(),
    credential: { label: credentialSource.label, live: credentialSource.live },

    turnsToDecisionReady: {
      note: credentialSource.live
        ? "Approved actions need Agent K, which doesn't exist yet — this measures turns-to-decision-ready, per the spec's own sequencing note, not turns-to-action. The composer step is a scripted stub — see stub-composer.ts."
        : "Approved actions need Agent K (not merged) — measuring turns-to-decision-ready instead. No live Typesafe credential exists in this environment, so every resolver turn below failed with not_configured; turnPassRate reflects that honestly. Composer step is a scripted stub — see stub-composer.ts. Baselines are an estimated protocol, not stopwatch-measured — see corpus/baselines.ts.",
      episodes,
      aggregate: aggregateEpisodes(episodes),
      baselines: HAND_DONE_BASELINES,
      baselineSummary: summarizeBaselines(),
    },

    confidenceCurve: {
      note: credentialSource.live
        ? "Live Typesafe credential detected via TYPESAFE_API_KEY — this curve reflects a real Jev corpus run."
        : "No live Typesafe credential exists anywhere in this worktree (Docs/resolver.md). Every corpus item below failed with not_configured, so buckets/accuracy are empty by construction, not by a bug — see failureBreakdown. Set TYPESAFE_API_KEY to run this for real.",
      corpusSize: UTTERANCE_CORPUS.length,
      failureBreakdown: failureBreakdown(corpusResults),
      classifiedCount: classified.length,
      overallAccuracy: overallAccuracy(classified),
      buckets,
      thresholdRecommendation: recommendThresholds(buckets),
      investigateCompareConfusion: confusionPair(classified, "INVESTIGATE", "COMPARE"),
    },

    latency: {
      stages: [resolutionLatency, manipulationLatency, unmeasurableStage("firstSkeleton", 1500, "composer (F) and shell (G)"), unmeasurableStage("fullSurface", 4000, "composer (F) and shell (G)")],
    },

    tiering: aggregateTierSplits(tierSplits),

    breadth: {
      categories: breadthCategories,
      totalTasks: PM_TASKS.length,
      requiredCategoriesCovered: REQUIRED_CATEGORIES.every((c: TaskCategory) => (breadthCategories[c] ?? 0) > 0),
    },

    modelComparison: { plan: planComparison(), note: "Blocked on Agent F (composer) — see model-comparison.ts. Plan lists the real allowlisted models; no comparison rows can be produced without a composer to run." },

    degradation,

    grounding: { grounded: checkGrounding(sampleGroundedSurface()), ungrounded: checkGrounding(sampleUngroundedSurface()) },

    accessibility: { results: accessibilityResults, byMode: summarizeByMode(accessibilityResults) },

    gaps: [
      "turns-to-action (the real headline) needs Agent K (approval gate) — not merged. Measuring turns-to-decision-ready instead, per the spec's own sequencing note.",
      "Composer (Agent F) is not merged — episode/turns-to-decision-ready numbers above run through a scripted stub (stub-composer.ts), not real composition. Labeled a harness self-test throughout.",
      "No live Typesafe credential exists in this worktree — the confidence-vs-accuracy curve has no real data (every corpus call returns not_configured). Set TYPESAFE_API_KEY to produce a real curve.",
      "Hand-done Linear baselines are an estimated step-count/time protocol (corpus/baselines.ts), not stopwatch-measured against a live Linear workspace — no interactive session was available to this agent.",
      "Cross-model composer comparison (item 7) needs Agent F — see model-comparison.ts.",
      "Export fidelity (item 9) needs Agent J — see export-fidelity.test.ts (skipped).",
      "Interaction freeze under load (item 10) needs Agent G's shell — see interaction-freeze.test.ts (skipped).",
      "firstSkeleton/fullSurface latency stages need Agent F + Agent G — not measurable yet.",
    ],
  };
}

export function formatReportMarkdown(report: Report): string {
  const lines: string[] = [];
  lines.push(`# dino eval report`);
  lines.push(``);
  lines.push(`Generated ${report.generatedAt} · credential source: ${report.credential.label} (live: ${report.credential.live})`);
  lines.push(``);

  lines.push(`## 0. Turns-to-decision-ready vs hand-done baseline`);
  lines.push(report.turnsToDecisionReady.note);
  lines.push(``);
  lines.push(`| task | turns-to-decision-ready | episode complete | turn pass rate | baseline turns | baseline est. minutes |`);
  lines.push(`|---|---|---|---|---|---|`);
  for (const ep of report.turnsToDecisionReady.episodes) {
    const baseline = report.turnsToDecisionReady.baselines.find((b) => b.taskId === ep.taskId);
    lines.push(
      `| ${ep.taskId} | ${ep.turnsToDecisionReady ?? "never"} | ${ep.episodeComplete ? "yes" : "no"} | ${ep.turnPassRate === null ? "n/a" : ep.turnPassRate.toFixed(2)} | ${baseline?.turns ?? "?"} | ${baseline?.estimatedMinutes ?? "?"} |`,
    );
  }
  lines.push(``);
  const agg = report.turnsToDecisionReady.aggregate;
  const composerIsStub = report.gaps.some((g) => g.includes("stub-composer.ts"));
  // A number that can be quoted out of context must carry its caveat INLINE, not
  // in a section header. "Episode completion 100%" screenshots beautifully and
  // means nothing while the composer is a scripted stub — so it does not get to
  // appear without saying so in the same sentence.
  const episodeQualifier = composerIsStub
    ? " (SCRIPTED STUB — measures the harness, not the product)"
    : "";
  lines.push(`Aggregate: episode completion ${(agg.episodeCompletionRate * 100).toFixed(0)}%${episodeQualifier} · mean turns-to-decision-ready ${agg.meanTurnsToDecisionReady?.toFixed(2) ?? "n/a"} · turn pass rate ${agg.turnPassRate === null ? "n/a" : (agg.turnPassRate * 100).toFixed(0) + "%"}`);
  lines.push(`Hand-done baseline: mean ${report.turnsToDecisionReady.baselineSummary.meanTurns.toFixed(1)} turns / ${report.turnsToDecisionReady.baselineSummary.meanMinutes.toFixed(1)} min (estimated, not stopwatch-measured — see corpus/baselines.ts)`);
  lines.push(``);

  lines.push(`## 1. Confidence-vs-accuracy curve`);
  lines.push(report.confidenceCurve.note);
  lines.push(``);
  lines.push(`Corpus size: ${report.confidenceCurve.corpusSize} · scored: ${report.confidenceCurve.classifiedCount} · failures: ${JSON.stringify(report.confidenceCurve.failureBreakdown)}`);
  lines.push(`Overall accuracy: ${report.confidenceCurve.overallAccuracy === null ? "n/a (no scored items)" : (report.confidenceCurve.overallAccuracy * 100).toFixed(1) + "%"}`);
  lines.push(``);
  lines.push(`| confidence bucket | n | accuracy |`);
  lines.push(`|---|---|---|`);
  for (const b of report.confidenceCurve.buckets) {
    lines.push(`| [${b.lower}, ${b.upper}] | ${b.n} | ${b.accuracy === null ? "n/a" : (b.accuracy * 100).toFixed(0) + "%"} |`);
  }
  lines.push(``);
  lines.push(`Recommended thresholds: high=${report.confidenceCurve.thresholdRecommendation.high ?? "n/a"}, low=${report.confidenceCurve.thresholdRecommendation.low ?? "n/a"} — ${report.confidenceCurve.thresholdRecommendation.rationale}`);
  const ic = report.confidenceCurve.investigateCompareConfusion;
  lines.push(`INVESTIGATE/COMPARE confusion: ${ic.confused}/${ic.n} (${ic.confusionRate === null ? "n/a" : (ic.confusionRate * 100).toFixed(0) + "%"})`);
  lines.push(``);

  lines.push(`## 3. Latency, per stage`);
  lines.push(`| stage | budget (ms) | p50 | p95 | n | within budget |`);
  lines.push(`|---|---|---|---|---|---|`);
  for (const s of report.latency.stages) {
    lines.push(`| ${s.stage} | ${s.budgetMs ?? "n/a"} | ${s.p50?.toFixed(2) ?? "n/a"} | ${s.p95?.toFixed(2) ?? "n/a"} | ${s.n} | ${s.withinBudget === null ? "n/a" : s.withinBudget ? "yes" : "no"}${s.note ? ` (${s.note})` : ""} |`);
  }
  lines.push(``);

  lines.push(`## 4. Component tiering`);
  const t = report.tiering;
  lines.push(`T1: ${t.tier1} · T2: ${t.tier2} · T3: ${t.tier3} · unknown: ${t.unknown} · synthesis rate: ${t.synthesisRate === null ? "n/a" : (t.synthesisRate * 100).toFixed(1) + "%"}`);
  lines.push(``);

  lines.push(`## 2b. Task coverage breadth`);
  lines.push(`${report.breadth.totalTasks} tasks · required categories covered: ${report.breadth.requiredCategoriesCovered ? "yes" : "no"}`);
  lines.push(`Categories: ${JSON.stringify(report.breadth.categories)}`);
  lines.push(``);

  lines.push(`## 7. Cross-model comparison`);
  lines.push(report.modelComparison.note);
  lines.push(`Allowlisted models: ${report.modelComparison.plan.models.map((m) => m.id).join(", ")}`);
  lines.push(``);

  lines.push(`## 6. Resolver degradation`);
  lines.push(`| case | reason | wall-clock ms | hung |`);
  lines.push(`|---|---|---|---|`);
  for (const d of report.degradation) {
    const reason = "reason" in d.outcome ? d.outcome.reason : "n/a";
    lines.push(`| ${d.name} | ${reason} | ${d.wallClockMs} | ${d.hung ? "YES — BUG" : "no"} |`);
  }
  lines.push(``);

  lines.push(`## 5. Grounding`);
  lines.push(`Grounded fixture: pass=${report.grounding.grounded.pass}. Ungrounded fixture: pass=${report.grounding.ungrounded.pass}, unsourced=${JSON.stringify(report.grounding.ungrounded.unsourced)}`);
  lines.push(``);

  lines.push(`## 8. Accessibility`);
  lines.push(`Components checked: ${report.accessibility.results.length} · with violations: ${report.accessibility.results.filter((r) => r.violationCount > 0).length}`);
  lines.push(`Manual screen-reader checklist: evals/screenreader-checklist.md (not yet run — see gaps)`);
  lines.push(``);

  lines.push(`## Gaps`);
  for (const g of report.gaps) lines.push(`- ${g}`);
  lines.push(``);

  return lines.join("\n");
}
