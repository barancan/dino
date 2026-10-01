/**
 * The episode runner — multi-turn scripted sessions over a real `Dino<I>` instance.
 * Reports per-turn AND per-episode success rates SEPARATELY, per the milestone brief:
 * a product can have a high turn-pass rate and a near-zero multi-turn completion rate
 * at once (EvoGenUI-Bench, `Docs/02-research.md`: 74.9% turn pass, 37.3% five-turn
 * episode completion — "single-turn quality does not predict multi-turn quality, and
 * products live in multi-turn").
 */
import { applyBatch, isIntentFailure, type InputEvent, type SurfaceState, type TurnFrame } from "@dino/core";
import type { Dino } from "@dino/core/server";

/** One scripted turn. `assert` checks something beyond "the turn didn't fail" — e.g.
 *  the surface still answers an earlier question after a later turn narrowed it
 *  (the "turn-five question" the milestone brief names). Returning a string fails the
 *  turn with that reason; `true`/`undefined` passes. */
export interface EpisodeTurn<I extends string> {
  event: InputEvent;
  assert?: (ctx: { frames: TurnFrame<I>[]; state: SurfaceState<I> | null; priorState: SurfaceState<I> | null }) => boolean | string;
}

export interface EpisodeScript<I extends string> {
  id: string;
  /** The state the episode starts from — `null` is a valid start (no cold start). */
  initialState: SurfaceState<I> | null;
  turns: readonly EpisodeTurn<I>[];
}

export interface TurnResult<I extends string> {
  index: number;
  ok: boolean;
  reason?: string;
  frames: TurnFrame<I>[];
  stateAfter: SurfaceState<I> | null;
}

export interface EpisodeResult<I extends string> {
  id: string;
  turns: TurnResult<I>[];
  /** Every turn in the episode succeeded. */
  episodeOk: boolean;
}

export interface EpisodeReport<I extends string> {
  episodes: EpisodeResult<I>[];
  totalTurns: number;
  okTurns: number;
  /** okTurns / totalTurns, across every episode — independent of episode-level pass. */
  turnRate: number;
  /** episodes where every turn succeeded, divided by total episodes. */
  episodeRate: number;
}

/** A terminal `TurnFrame` kind — `turn()` always ends on exactly one of these. */
function isTerminal<I extends string>(frame: TurnFrame<I>): boolean {
  return frame.kind === "patches" || frame.kind === "prose" || frame.kind === "offer" || frame.kind === "failure";
}

/**
 * Runs one scripted episode, applying `patches` frames (and NOT `offer` frames — those
 * are pending user approval in the real UI, so an episode that keeps going past an
 * offer continues against the UNCHANGED surface, same as `DinoProvider` would) through
 * `dino.validator`, the same validator `createDino` builds internally. Tracks
 * `recentIntents` capped at 3, matching `StateProjection`'s own "labels only, max 3".
 */
export async function runEpisode<I extends string>(dino: Dino<I>, script: EpisodeScript<I>): Promise<EpisodeResult<I>> {
  let state = script.initialState;
  const recent: I[] = [];
  const results: TurnResult<I>[] = [];

  for (let index = 0; index < script.turns.length; index++) {
    const turn = script.turns[index]!;
    const frames: TurnFrame<I>[] = [];
    for await (const frame of dino.turn(turn.event, state, recent)) frames.push(frame);

    const terminal = frames.find(isTerminal);
    const failureFrame = frames.find((f): f is Extract<TurnFrame<I>, { kind: "failure" }> => f.kind === "failure");

    const priorState = state;
    if (terminal && terminal.kind === "patches" && state) {
      const applied = applyBatch(state, terminal.patches, dino.validator);
      if (applied.ok) state = applied.state as SurfaceState<I>;
    }

    const resolveFrame = frames.find((f): f is Extract<TurnFrame<I>, { kind: "resolve" }> => f.kind === "resolve");
    if (resolveFrame && !isIntentFailure(resolveFrame.outcome)) {
      recent.unshift(resolveFrame.outcome.mode.choice);
      recent.length = Math.min(recent.length, 3);
    }

    let ok = !failureFrame;
    let reason = failureFrame ? `${failureFrame.reason}: ${failureFrame.detail}` : undefined;
    if (ok && turn.assert) {
      const verdict = turn.assert({ frames, state, priorState });
      if (verdict !== true && verdict !== undefined) {
        ok = false;
        reason = typeof verdict === "string" ? verdict : "turn assertion failed";
      }
    }

    results.push({ index, ok, reason, frames, stateAfter: state });
  }

  return { id: script.id, turns: results, episodeOk: results.every((t) => t.ok) };
}

export async function runEpisodes<I extends string>(dino: Dino<I>, scripts: readonly EpisodeScript<I>[]): Promise<EpisodeReport<I>> {
  const episodes: EpisodeResult<I>[] = [];
  for (const script of scripts) episodes.push(await runEpisode(dino, script));

  const totalTurns = episodes.reduce((n, e) => n + e.turns.length, 0);
  const okTurns = episodes.reduce((n, e) => n + e.turns.filter((t) => t.ok).length, 0);
  const okEpisodes = episodes.filter((e) => e.episodeOk).length;

  return {
    episodes,
    totalTurns,
    okTurns,
    turnRate: totalTurns > 0 ? okTurns / totalTurns : 0,
    episodeRate: episodes.length > 0 ? okEpisodes / episodes.length : 0,
  };
}
