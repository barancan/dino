import { ANTHROPIC_MODELS, OPENAI_MODELS } from "@/contracts";
import type { ModelOption } from "@/contracts";
import { PM_TASKS } from "../corpus/tasks";

/**
 * Spec item 7: "run the composer suite against each allowlisted model and
 * report quality and cost side by side... make it one command."
 *
 * BLOCKED ON F. There is no composer (`src/composer/**`) in this worktree —
 * "the composer suite" this item asks to run doesn't exist yet to run. What
 * IS real here: the actual model allowlist (`ANTHROPIC_MODELS`/
 * `OPENAI_MODELS` from `src/contracts`, the same server-curated lists Agent
 * I's settings UI picks from — "the user never types a model id") and the
 * real task corpus each model run would be scored against. `planComparison`
 * is the "one command" shape ready to receive F: once
 * `ComposerProvider.compose` exists, replace the `NotImplementedError`
 * throw in `runComparison` with one call per (model, task) pair, scored by
 * `evals/lib/episode-runner.ts`'s existing per-episode/per-turn metrics —
 * nothing else in this file should need to change.
 */
export class NotImplementedError extends Error {}

export interface ComparisonPlan {
  models: ModelOption[];
  taskCount: number;
}

export function planComparison(): ComparisonPlan {
  return { models: [...ANTHROPIC_MODELS, ...OPENAI_MODELS], taskCount: PM_TASKS.length };
}

export interface ModelComparisonRow {
  modelId: string;
  episodeCompletionRate: number;
  turnPassRate: number | null;
  meanTurnsToDecisionReady: number | null;
  /** Real cost tracking needs the composer's actual token usage, which does
   *  not exist yet either. */
  estimatedCostUsd: null;
}

/** Throws until F exists — see the module doc. Never fabricates comparison
 *  rows to fill this in; a placeholder number here would be indistinguishable
 *  from a real one in the final report, which is worse than an explicit gap. */
export async function runComparison(): Promise<ModelComparisonRow[]> {
  throw new NotImplementedError(
    "Cross-model composer comparison needs Agent F's composer (src/composer/**), which is not merged in this worktree. " +
      "See evals/README.md and the final report's 'what waits on F/G/J/K' section.",
  );
}
