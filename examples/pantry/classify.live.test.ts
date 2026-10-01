/**
 * LIVE classifier run — real Jev, no composer needed.
 *
 * Skips itself unless BOTH are true: examples/pantry/.env.local holds TYPESAFE_API_KEY
 * and DINO_LIVE=1 is set. The second gate exists so that a developer with a key on disk
 * does not spend classifier calls — and inherit network flakiness — on every ordinary
 * `pnpm -r test`. Run on purpose with:
 *
 *   DINO_LIVE=1 pnpm --filter pantry exec vitest run classify.live --reporter=verbose
 *
 * It asserts only STRUCTURE (no failures, probabilities sum to 1, latency recorded).
 * It deliberately does not assert accuracy: the whole point is to see the confidence
 * distribution on a three-intent taxonomy for the first time, before anyone tunes a
 * threshold. DEFAULT_ESCALATION was 0.75/0.5 (a placeholder) when this file was first
 * written; M5's corpus-scale run (`evals/run-live-eval.test.ts`, `evals/report.md`)
 * derived 0.65/0.5 from real data, now the library default (`confidenceGate.ts`).
 *
 * Why the dynamic import: vitest does not load .env.local, and ESM hoists static
 * imports — dino.config.ts would be evaluated with an empty key before any loader ran.
 *
 * The env-loading/gate logic itself lives in `evals/liveEnv.ts`, shared with
 * `evals/run-live-eval.test.ts` (M5's corpus-scale run of this same pattern).
 */
import { describe, it, expect } from "vitest";
import type { InputEvent, IntentResult, ResolveOutcome } from "@dino/core";
import { isIntentFailure } from "@dino/core";
import { utterances } from "./classify.live.utterances";
import { hasLiveKey } from "./evals/liveEnv";

const hasKey = hasLiveKey(); // also loads .env.local as a side effect (see evals/liveEnv.ts)
const at = () => new Date().toISOString();

function fmt(o: ResolveOutcome<string>): string {
  if (isIntentFailure(o)) return `FAILED ${o.reason}${o.detail ? " — " + o.detail : ""}`;
  const sorted = Object.entries(o.mode.probabilities).sort((a, b) => b[1] - a[1]);
  const [top, second] = [sorted[0], sorted[1]];
  const runner = second ? `${second[0]}@${second[1].toFixed(2)}` : "—";
  return [
    `${o.mode.choice.padEnd(7)} conf=${o.mode.confidence.toFixed(2)} p=${top?.[1].toFixed(2) ?? "?"} runner=${runner.padEnd(13)}`,
    `rung=${o.rung.choice.padEnd(8)} rconf=${o.rung.confidence.toFixed(2)}`,
    `cont=${o.continuity.choice.padEnd(7)} scope=${o.scope.choice.padEnd(8)} ${String(o.latencyMs).padStart(4)}ms`,
  ].join("  ");
}

describe.skipIf(!hasKey)("LIVE Jev classification over the pantry taxonomy", () => {
  it("classifies the utterance set and prints the confidence distribution", async () => {
    const { dino } = await import("./dino.config");
    const lines: string[] = [];
    const outcomes: ResolveOutcome<string>[] = [];

    for (const u of utterances) {
      const ev: InputEvent = { kind: "utterance", text: u.text, at: at() };
      const o = await dino.resolve(ev, null, []);
      outcomes.push(o);
      lines.push(`${u.label.padEnd(14)} "${u.text}"`.padEnd(78) + "\n    " + fmt(o));
    }

    // A real manipulation event against the real (deterministic, no-model) cold start.
    const cold = await dino.coldStart();
    if (cold) {
      const ev: InputEvent = {
        kind: "manipulation",
        componentId: "pantry-table",
        action: "plan_meals",
        payload: { componentId: "pantry-table", recordId: Object.keys(cold.components)[0] ?? "" },
        description: "Plan meals using the paprika that expires Thursday",
        at: at(),
      };
      const o = await dino.resolve(ev, cold, ["RESTOCK"]);
      outcomes.push(o);
      lines.push(`${"manipulation".padEnd(14)} plan_meals on pantry-table (state=RESTOCK)`.padEnd(78) + "\n    " + fmt(o));
    }

    const ok = outcomes.filter((o): o is IntentResult<string> => !isIntentFailure(o));
    const lat = ok.map((o) => o.latencyMs).sort((a, b) => a - b);
    const p = (q: number) => lat[Math.min(lat.length - 1, Math.floor(q * lat.length))] ?? 0;
    const confs = ok.map((o) => o.mode.confidence);
    const mean = confs.reduce((a, b) => a + b, 0) / Math.max(1, confs.length);

    console.log(
      "\n=== LIVE Jev — pantry taxonomy (FIND / PLAN / RESTOCK) ===\n" +
        lines.join("\n") +
        `\n\n  resolved ${ok.length}/${outcomes.length}` +
        `  latency p50=${p(0.5)}ms p95=${p(0.95)}ms` +
        `  mode-confidence mean=${mean.toFixed(2)} min=${Math.min(...confs).toFixed(2)} max=${Math.max(...confs).toFixed(2)}` +
        `\n  DEFAULT_ESCALATION: takeover>=0.65  offer>=0.50  — judge these against the rung confidences above\n`,
    );

    // Structure only. Accuracy is a human read of the table, not an assertion.
    for (const o of outcomes) expect(isIntentFailure(o), fmt(o)).toBe(false);
    for (const o of ok) {
      const sum = Object.values(o.mode.probabilities).reduce((a, b) => a + b, 0);
      expect(Math.abs(sum - 1)).toBeLessThan(0.05);
      expect(o.latencyMs).toBeGreaterThan(0);
      expect(o.modelVersion).toBe("jev-1.13.0");
    }
  }, 60_000);
});
