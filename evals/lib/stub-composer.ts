import type { SurfacePatch } from "@/contracts/surface";
import type { PmTask } from "../corpus/tasks";
import { samplePropsFor } from "./sample-props";

/**
 * ============================== STUB — NOT F ==============================
 *
 * There is no composer (Agent F, `src/composer/**`) in this worktree — see
 * the final report. This module is a scripted stand-in that reveals a
 * task's `requiredComponentTypes` one per turn, in the order the task
 * declares them, so `evals/lib/episode-runner.ts` has something real to run
 * turn-counting and episode-completion aggregation against end to end.
 *
 * It is DETERMINISTIC AND ALWAYS "SUCCEEDS" by construction — it cannot
 * fail to reach decision-ready, because it was written by hand to know the
 * answer. Numbers produced through this module are a harness self-test,
 * never a product claim. `report.ts` labels every number that passes
 * through this module accordingly, and nothing in the final report presents
 * a stub-composer number as if it were F's real output.
 *
 * The real integration seam is `ComposerProvider` (`src/contracts/
 * provider.ts`): `compose(input: ComposeInput): AsyncIterable<ComposeOutcome>`,
 * where a `{kind: "patches", patches}` outcome is exactly the
 * `SurfacePatch[]` this stub returns per turn. Swapping F in means driving
 * `composer.compose(...)` and collecting its patches instead of calling
 * `stubComposeTurn` — nothing else in `episode-runner.ts` changes.
 * ============================================================================
 */

function addComponentPatch(componentId: string, type: string): SurfacePatch {
  return {
    op: "addComponent",
    id: componentId,
    component: { id: componentId, type, props: samplePropsFor(type) },
    parent: "root",
  };
}

export function componentIdFor(task: PmTask, type: string): string {
  return `${task.id}-${type}`;
}

/** One turn's patches: reveal `requiredComponentTypes[turnIndex]`, if the
 *  task has one at that index. Returns `[]` on a turn that doesn't add
 *  anything new — a real composer will do this too (most turns stay on the
 *  bottom rung; see the concept doc's escalation ladder). */
export function stubComposeTurn(task: PmTask, turnIndex: number): SurfacePatch[] {
  const type = task.requiredComponentTypes[turnIndex];
  if (!type) return [];
  return [addComponentPatch(componentIdFor(task, type), type)];
}

/** Ambient cold start (spec: "the workspace opens already composed") —
 *  every required type appears at once, turn 0, rather than one per
 *  utterance-turn, since there is no utterance to drive an ambient task. */
export function stubComposeAmbient(task: PmTask): SurfacePatch[] {
  return task.requiredComponentTypes.map((type) => addComponentPatch(componentIdFor(task, type), type));
}
