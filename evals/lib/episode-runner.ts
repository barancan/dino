import type { CredentialStore } from "@/contracts/credentials";
import { isIntentFailure, type Mode, type ResolveOutcome } from "@/contracts/intent";
import type { SurfaceState } from "@/contracts/surface";
import { applyBatch } from "@/surface";
import { resolveIntent } from "@/resolver";
import type { PmTask } from "../corpus/tasks";
import { catalogValidator } from "./catalog-validator";
import { samplePropsFor } from "./sample-props";
import { stubComposeAmbient, stubComposeTurn } from "./stub-composer";
import { utteranceEvent } from "./resolver-harness";

/**
 * Spec items 0 ("turns-to-decision-ready... until K lands") and 2
 * ("multi-turn episodes... assert the surface still answers the turn-five
 * question"). The RESOLVER call in every turn is real (`resolveIntent`,
 * unmocked). The COMPOSER step is the stub from `stub-composer.ts` — see
 * that file's header for exactly what that means and doesn't mean.
 */
export interface EpisodeTurnResult {
  turnIndex: number;
  utterance: string | null;
  outcome: ResolveOutcome | null;
  /** null when there's no gold mode to score against (the ambient turn) or
   *  the resolver failed outright — a failure is never silently "correct". */
  resolverPassed: boolean | null;
  decisionReadyAfterTurn: boolean;
}

export interface EpisodeResult {
  taskId: string;
  turns: EpisodeTurnResult[];
  /** 1-indexed turn count at which the surface first held every required
   *  component type. null if it never did within the episode. */
  turnsToDecisionReady: number | null;
  /** Spec item 2: "assert the surface still answers the turn-five
   *  question" — decision-ready still true at the LAST turn, not just at
   *  some point mid-episode. This is the episode-completion bit. */
  episodeComplete: boolean;
  /** Fraction of scoreable turns (has a gold mode, resolver didn't fail)
   *  where the resolver's top mode matched gold. */
  turnPassRate: number | null;
  finalState: SurfaceState;
}

function emptyState(id: string): SurfaceState {
  return {
    id,
    mode: "LOCATE",
    root: "root",
    components: { root: { id: "root", type: "Prose", props: samplePropsFor("Prose") } },
    data: {},
    provenance: {},
    revision: 0,
  };
}

function isDecisionReady(state: SurfaceState, requiredComponentTypes: readonly string[]): boolean {
  if (requiredComponentTypes.length === 0) return true; // rung-one tasks need no UI at all
  const presentTypes = new Set(Object.values(state.components).map((c) => c.type));
  return requiredComponentTypes.every((t) => presentTypes.has(t));
}

export async function runEpisode(task: PmTask, credentialStore: CredentialStore): Promise<EpisodeResult> {
  let state = emptyState(`episode-${task.id}`);
  const turns: EpisodeTurnResult[] = [];
  const recentIntents: Mode[] = [];

  if (task.turns.length === 0) {
    // Ambient cold start: still a real resolveIntent call (kind "ambient"),
    // and the stub reveals everything at once — "the workspace opens
    // already composed" (00-concept.md).
    const outcome = await resolveIntent({ kind: "ambient", trigger: "cold-start", at: new Date(0).toISOString() }, state, [], {
      credentialStore,
      log: () => {},
    });
    const patches = stubComposeAmbient(task);
    if (patches.length > 0) {
      const result = applyBatch(state, patches, catalogValidator());
      if (!result.ok) throw new Error(`episode ${task.id}: ambient compose failed: ${result.error}`);
      state = result.state;
    }
    const decisionReadyAfterTurn = isDecisionReady(state, task.requiredComponentTypes);
    turns.push({ turnIndex: 0, utterance: null, outcome, resolverPassed: null, decisionReadyAfterTurn });
  } else {
    for (let i = 0; i < task.turns.length; i++) {
      const text = task.turns[i]!;
      const goldMode = task.goldModes[i];
      // eslint-disable-next-line no-await-in-loop -- each turn depends on the previous turn's state
      const outcome = await resolveIntent(utteranceEvent(text), state, recentIntents.slice(-3), { credentialStore, log: () => {} });
      let resolverPassed: boolean | null = null;
      if (goldMode !== undefined) {
        resolverPassed = !isIntentFailure(outcome) && outcome.mode.choice === goldMode;
      }
      if (!isIntentFailure(outcome)) recentIntents.push(outcome.mode.choice);

      const patches = stubComposeTurn(task, i);
      if (patches.length > 0) {
        const result = applyBatch(state, patches, catalogValidator());
        if (!result.ok) throw new Error(`episode ${task.id} turn ${i}: compose failed: ${result.error}`);
        state = result.state;
      }
      const decisionReadyAfterTurn = isDecisionReady(state, task.requiredComponentTypes);
      turns.push({ turnIndex: i, utterance: text, outcome, resolverPassed, decisionReadyAfterTurn });
    }
  }

  const firstReadyIndex = turns.findIndex((t) => t.decisionReadyAfterTurn);
  const scoreable = turns.filter((t) => t.resolverPassed !== null);

  return {
    taskId: task.id,
    turns,
    turnsToDecisionReady: firstReadyIndex >= 0 ? firstReadyIndex + 1 : null,
    episodeComplete: turns.length > 0 ? turns[turns.length - 1]!.decisionReadyAfterTurn : false,
    turnPassRate: scoreable.length > 0 ? scoreable.filter((t) => t.resolverPassed).length / scoreable.length : null,
    finalState: state,
  };
}

export async function runAllEpisodes(tasks: readonly PmTask[], credentialStore: CredentialStore): Promise<EpisodeResult[]> {
  const results: EpisodeResult[] = [];
  for (const task of tasks) {
    // eslint-disable-next-line no-await-in-loop -- keeps per-task timing/ordering simple and predictable
    results.push(await runEpisode(task, credentialStore));
  }
  return results;
}

export interface EpisodeAggregate {
  episodeCompletionRate: number;
  turnPassRate: number | null;
  meanTurnsToDecisionReady: number | null;
}

export function aggregateEpisodes(results: readonly EpisodeResult[]): EpisodeAggregate {
  const completed = results.filter((r) => r.episodeComplete).length;
  const scored = results.filter((r) => r.turnPassRate !== null);
  const reached = results.filter((r) => r.turnsToDecisionReady !== null).map((r) => r.turnsToDecisionReady as number);
  return {
    episodeCompletionRate: results.length > 0 ? completed / results.length : 0,
    turnPassRate: scored.length > 0 ? scored.reduce((sum, r) => sum + (r.turnPassRate as number), 0) / scored.length : null,
    meanTurnsToDecisionReady: reached.length > 0 ? reached.reduce((a, b) => a + b, 0) / reached.length : null,
  };
}
