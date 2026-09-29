import { PM_TASKS, type PmTask } from "./tasks";

/**
 * Hand-done baselines — the denominator the headline metric (turns-to-action,
 * eventually turns-to-decision-ready today) is judged against.
 *
 * The brief for this package is explicit: "capture the hand-done baselines
 * now... better measured while the tasks are fresh than reconstructed
 * later." That instruction assumes a person at a keyboard, in a real Linear
 * workspace, with a stopwatch. This agent has neither a live Linear
 * workspace nor hands — there is no interactive UI session available in
 * this environment to actually click through Linear and time it.
 *
 * What this module ships instead: a fixed, falsifiable RUBRIC for what
 * counts as one "turn" doing a task by hand, applied to every task in
 * `evals/corpus/tasks.ts` as an explicit step list — not a vague estimate.
 * `estimatedMinutes` is reasoned from that same step list (a page load, a
 * read, a type-and-send each cost roughly what they look like they cost),
 * clearly labeled `measured: false` throughout. This is the instrument
 * for capturing the REAL baseline, filled in with the best estimate
 * available today — not a substitute for someone actually running it.
 *
 * **This is item 0's biggest open gap. See the final report**: before the
 * turns-to-action number means anything, a person should run every task in
 * `PM_TASKS` by hand in a real Linear workspace, with a stopwatch, and
 * replace `estimatedMinutes` (and, if the step count comes out different in
 * practice, `baseline.turns`) with what actually happened. The task list is
 * deliberately short (10 tasks) so that run is an afternoon, not a project.
 *
 * The rubric — one "turn" is exactly one of:
 *   - a page/view navigation (open an issue, switch to a cycle view, open a doc)
 *   - a search or filter action
 *   - a tab/context switch (Linear -> docs, docs -> Slack, etc.)
 *   - a field edit or comment composed and sent
 *   - reading a page is folded into the navigation that opened it, not counted
 *     separately, since dino doesn't separately charge for reading either.
 */
export interface BaselineEntry {
  taskId: string;
  turns: number;
  estimatedMinutes: number;
  measured: false;
  steps: readonly string[];
}

export function baselineFor(task: PmTask): BaselineEntry {
  return { taskId: task.id, turns: task.baseline.turns, estimatedMinutes: task.baseline.estimatedMinutes, measured: false, steps: task.baseline.steps };
}

export const HAND_DONE_BASELINES: BaselineEntry[] = PM_TASKS.map(baselineFor);

export interface BaselineSummary {
  n: number;
  meanTurns: number;
  medianTurns: number;
  meanMinutes: number;
  medianMinutes: number;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

export function summarizeBaselines(entries: readonly BaselineEntry[] = HAND_DONE_BASELINES): BaselineSummary {
  const turns = entries.map((e) => e.turns);
  const minutes = entries.map((e) => e.estimatedMinutes);
  return {
    n: entries.length,
    meanTurns: turns.reduce((a, b) => a + b, 0) / entries.length,
    medianTurns: median(turns),
    meanMinutes: minutes.reduce((a, b) => a + b, 0) / entries.length,
    medianMinutes: median(minutes),
  };
}
