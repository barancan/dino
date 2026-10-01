/**
 * Runs a labeled corpus through `dino.resolve()` and builds the mode/rung
 * confidence-vs-accuracy samples the `curve` module buckets. Generic over any
 * `Dino<I>` — exercised offline against the synthetic library fixture in this
 * package's own tests, and reused UNCHANGED by `examples/pantry`'s live eval against
 * real Jev (the milestone's own instruction: build the curve machinery once, point it
 * at a real `Dino` for the real run).
 */
import { isIntentFailure, type Rung } from "@dino/core";
import type { Dino } from "@dino/core/server";
import type { LabeledPrediction } from "./curve";
import { percentiles, type Percentiles } from "./latency";

export interface LabeledUtterance<I extends string> {
  id: string;
  text: string;
  mode: I;
  rung: Rung;
  /** Free-form corpus tag — "clear" / "ambiguous" / "injection" / a scope name, etc.
   *  Carried through to samples for slicing the report; not read by this module. */
  category?: string;
}

export interface ClassificationSample<I extends string> {
  item: LabeledUtterance<I>;
  failed: boolean;
  failureReason?: string;
  modePrediction?: { choice: I; confidence: number };
  modeCorrect?: boolean;
  rungPrediction?: { choice: Rung; confidence: number };
  rungCorrect?: boolean;
  scopeChoice?: string;
  latencyMs?: number;
}

export interface ClassificationEvalResult<I extends string> {
  samples: ClassificationSample<I>[];
  n: number;
  failures: number;
  modeSamples: LabeledPrediction[];
  rungSamples: LabeledPrediction[];
  scopeDistribution: Record<string, number>;
  latency: Percentiles;
}

export interface RunClassificationEvalOptions {
  /** Hard cap on the number of `resolve()` calls this function makes — the milestone's
   *  "capped at 300 calls per run" for the live eval. Enforced here, not left to the
   *  caller to remember. */
  callCap?: number;
  now?: () => number;
}

export async function runClassificationEval<I extends string>(
  dino: Dino<I>,
  corpus: readonly LabeledUtterance<I>[],
  options: RunClassificationEvalOptions = {},
): Promise<ClassificationEvalResult<I>> {
  const now = options.now ?? (() => Date.now());
  const callCap = options.callCap ?? corpus.length;
  const items = corpus.slice(0, Math.max(0, Math.min(callCap, corpus.length)));

  const samples: ClassificationSample<I>[] = [];
  const scopeDistribution: Record<string, number> = {};
  const latencies: number[] = [];

  for (const item of items) {
    const at = new Date(now()).toISOString();
    const outcome = await dino.resolve({ kind: "utterance", text: item.text, at }, null, []);

    if (isIntentFailure(outcome)) {
      samples.push({ item, failed: true, failureReason: outcome.reason, latencyMs: outcome.latencyMs });
      latencies.push(outcome.latencyMs);
      continue;
    }

    const modeCorrect = outcome.mode.choice === item.mode;
    const rungCorrect = outcome.rung.choice === item.rung;
    scopeDistribution[outcome.scope.choice] = (scopeDistribution[outcome.scope.choice] ?? 0) + 1;
    latencies.push(outcome.latencyMs);

    samples.push({
      item,
      failed: false,
      modePrediction: { choice: outcome.mode.choice, confidence: outcome.mode.confidence },
      modeCorrect,
      rungPrediction: { choice: outcome.rung.choice, confidence: outcome.rung.confidence },
      rungCorrect,
      scopeChoice: outcome.scope.choice,
      latencyMs: outcome.latencyMs,
    });
  }

  const modeSamples: LabeledPrediction[] = samples
    .filter((s): s is ClassificationSample<I> & { modePrediction: { choice: I; confidence: number }; modeCorrect: boolean } => !s.failed && s.modePrediction !== undefined)
    .map((s) => ({ confidence: s.modePrediction.confidence, correct: s.modeCorrect }));

  const rungSamples: LabeledPrediction[] = samples
    .filter((s): s is ClassificationSample<I> & { rungPrediction: { choice: Rung; confidence: number }; rungCorrect: boolean } => !s.failed && s.rungPrediction !== undefined)
    .map((s) => ({ confidence: s.rungPrediction.confidence, correct: s.rungCorrect }));

  return {
    samples,
    n: items.length,
    failures: samples.filter((s) => s.failed).length,
    modeSamples,
    rungSamples,
    scopeDistribution,
    latency: percentiles(latencies),
  };
}
