import { describe, expect, it } from "vitest";
import { createFixtureCredentialStore } from "@/resolver/credential-store.fixture";
import { PM_TASKS } from "../corpus/tasks";
import { aggregateEpisodes, runAllEpisodes, runEpisode } from "./episode-runner";

/**
 * These exercise the REAL resolver (unconfigured today, so every turn
 * legitimately fails with `not_configured`) and the STUB composer (see
 * `stub-composer.ts`). What's under test here is the harness's own
 * bookkeeping — turn counting, decision-ready detection, episode-completion
 * aggregation — not a claim about dino's real turns-to-decision-ready.
 */
describe("runEpisode", () => {
  it("the stub composer reaches decision-ready by the final turn for every task (harness self-test)", async () => {
    const store = createFixtureCredentialStore();
    for (const task of PM_TASKS) {
      // eslint-disable-next-line no-await-in-loop -- small fixed corpus, sequential for clear failure attribution
      const result = await runEpisode(task, store);
      expect(result.episodeComplete, `${task.id} did not reach decision-ready by its final turn`).toBe(true);
      expect(result.turnsToDecisionReady).not.toBeNull();
    }
  });

  it("with no live typesafe credential, every scored turn's resolverPassed is false (a failure is never silently correct)", async () => {
    const store = createFixtureCredentialStore();
    const task = PM_TASKS.find((t) => t.id === "refine-issue-102")!;
    const result = await runEpisode(task, store);
    const scored = result.turns.filter((t) => t.resolverPassed !== null);
    expect(scored.length).toBeGreaterThan(0);
    expect(scored.every((t) => t.resolverPassed === false)).toBe(true);
    expect(result.turnPassRate).toBe(0);
  });

  it("a rung-one task with no required components is decision-ready from turn one", async () => {
    const store = createFixtureCredentialStore();
    const task = PM_TASKS.find((t) => t.id === "locate-urgent-issue")!;
    const result = await runEpisode(task, store);
    expect(result.turnsToDecisionReady).toBe(1);
  });

  it("the ambient cold-start task composes everything on its single turn", async () => {
    const store = createFixtureCredentialStore();
    const task = PM_TASKS.find((t) => t.id === "monitor-cold-start")!;
    const result = await runEpisode(task, store);
    expect(result.turns).toHaveLength(1);
    expect(result.turns[0]!.utterance).toBeNull();
    expect(result.episodeComplete).toBe(true);
  });
});

describe("aggregateEpisodes", () => {
  it("aggregates completion rate, turn pass rate and mean turns-to-decision-ready", async () => {
    const store = createFixtureCredentialStore();
    const results = await runAllEpisodes(PM_TASKS, store);
    const agg = aggregateEpisodes(results);
    expect(agg.episodeCompletionRate).toBe(1); // the stub always completes, by construction
    expect(agg.turnPassRate).toBe(0); // no live credential -> every scored turn fails
    expect(agg.meanTurnsToDecisionReady).not.toBeNull();
  });
});
