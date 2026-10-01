/**
 * Markdown report generator — shared by this package's own offline demo
 * (`report.eval.ts`) and `examples/pantry/evals`' live run, so the report's shape is
 * built and tested ONCE against a fake transport before it is ever pointed at real
 * Jev output (`Docs/06-runtime-design.md`'s M5 row: "@dino/eval over a real Dino with
 * fake transport... the confidence-vs-accuracy curve with real Jev").
 */
import { formatBucketTable, type Bucket, type ThresholdRecommendation } from "./curve";
import type { Percentiles } from "./latency";

export interface CurveReportSection {
  title: string;
  buckets: Bucket[];
  recommendation: ThresholdRecommendation;
}

export interface EscalationRecommendation {
  takeoverMinConfidence: number;
  offerMinConfidence: number;
  evidence: string;
}

export interface EvalReportInput {
  generatedAt: string;
  n: number;
  modelVersion: string;
  sections: CurveReportSection[];
  escalation?: EscalationRecommendation;
  scopeDistribution: Record<string, number>;
  latency: Percentiles;
  notes?: string[];
}

function formatRecommendation(rec: ThresholdRecommendation): string {
  if (rec.threshold === null) return `No threshold recommended. ${rec.rationale}`;
  return [
    `Recommended threshold: **${rec.threshold}**.`,
    `${rec.rationale}.`,
    `At/above: n=${rec.aboveN}, accuracy=${rec.aboveAccuracy !== null ? (rec.aboveAccuracy * 100).toFixed(1) + "%" : "—"}.`,
    `Below: n=${rec.belowN}, accuracy=${rec.belowAccuracy !== null ? (rec.belowAccuracy * 100).toFixed(1) + "%" : "—"}.`,
  ].join(" ");
}

export function renderReport(input: EvalReportInput): string {
  const lines: string[] = [];
  lines.push(`# Confidence-vs-accuracy report`);
  lines.push("");
  lines.push(`Generated ${input.generatedAt} · model \`${input.modelVersion}\` · n=${input.n}`);
  lines.push("");

  for (const section of input.sections) {
    lines.push(`## ${section.title}`);
    lines.push("");
    lines.push(formatBucketTable(section.buckets));
    lines.push("");
    lines.push(formatRecommendation(section.recommendation));
    lines.push("");
  }

  if (input.escalation) {
    lines.push(`## Recommended \`DEFAULT_ESCALATION\``);
    lines.push("");
    lines.push(`\`takeoverMinConfidence: ${input.escalation.takeoverMinConfidence}\`, \`offerMinConfidence: ${input.escalation.offerMinConfidence}\``);
    lines.push("");
    lines.push(input.escalation.evidence);
    lines.push("");
  }

  lines.push(`## Scope distribution`);
  lines.push("");
  const scopeEntries = Object.entries(input.scopeDistribution).sort((a, b) => b[1] - a[1]);
  const total = scopeEntries.reduce((n, [, c]) => n + c, 0);
  lines.push("| scope | count | share |\n|---|---|---|");
  for (const [scope, count] of scopeEntries) {
    lines.push(`| ${scope} | ${count} | ${total > 0 ? ((count / total) * 100).toFixed(1) : "0.0"}% |`);
  }
  lines.push("");

  lines.push(`## Latency`);
  lines.push("");
  lines.push(`p50=${input.latency.p50}ms p95=${input.latency.p95}ms (n=${input.n})`);
  lines.push("");

  if (input.notes && input.notes.length > 0) {
    lines.push(`## Notes`);
    lines.push("");
    for (const note of input.notes) lines.push(`- ${note}`);
    lines.push("");
  }

  return lines.join("\n");
}
