/**
 * Per-stage latency against budgets. `Docs/06-runtime-design.md`'s M5 row: resolution's
 * budget is **p95 < 400ms** — revised from the Live gate check's p50 of 288ms
 * (`Docs/06-runtime-design.md`, "Live gate check" row) — after the first live run.
 *
 * Four stages, named the way the design doc names them:
 *   resolution        the classifier call — `IntentResult.latencyMs`, already measured
 *                      by the resolver itself; we just carry it through.
 *   firstSkeleton      wall time from turn start to the first `"skeleton"` TurnFrame —
 *                      `null` on a `text` rung, which never emits one.
 *   manipulationToPatch  for a `kind: "manipulation"` event only: wall time from turn
 *                      start to the first `"patches"`/`"offer"` frame — `null` for an
 *                      utterance, and `null` if the turn never reaches a patch (e.g. it
 *                      stayed on `text` or failed).
 *   fullSurface        wall time from turn start to the terminal frame, whatever kind.
 */
import type { InputEvent, SurfaceState, TurnFrame } from "@dino/core";
import type { Dino } from "@dino/core/server";

export interface StageLatencies {
  resolutionMs: number | null;
  firstSkeletonMs: number | null;
  manipulationToPatchMs: number | null;
  fullSurfaceMs: number;
}

export interface LatencyBudgets {
  /** `Docs/06-runtime-design.md`'s M5 row — p95, not p50. */
  resolutionP95Ms: number;
}

export const DEFAULT_LATENCY_BUDGETS: LatencyBudgets = { resolutionP95Ms: 400 };

function isTerminal<I extends string>(frame: TurnFrame<I>): boolean {
  return frame.kind === "patches" || frame.kind === "prose" || frame.kind === "offer" || frame.kind === "failure";
}

export async function measureTurnLatency<I extends string>(
  dino: Dino<I>,
  event: InputEvent,
  state: SurfaceState<I> | null,
  recent: readonly I[],
  now: () => number = () => performance.now(),
): Promise<{ frames: TurnFrame<I>[]; latencies: StageLatencies }> {
  const started = now();
  const frames: TurnFrame<I>[] = [];
  let resolutionMs: number | null = null;
  let firstSkeletonMs: number | null = null;
  let manipulationToPatchMs: number | null = null;
  let fullSurfaceMs: number | null = null;

  for await (const frame of dino.turn(event, state, recent)) {
    frames.push(frame);
    if (frame.kind === "resolve" && resolutionMs === null) {
      // Present on BOTH IntentResult and IntentFailure (contracts/intent.ts) — the
      // resolver measures its own latency whether or not the call succeeded.
      resolutionMs = frame.outcome.latencyMs;
    }
    if (frame.kind === "skeleton" && firstSkeletonMs === null) {
      firstSkeletonMs = now() - started;
    }
    if (event.kind === "manipulation" && manipulationToPatchMs === null && (frame.kind === "patches" || frame.kind === "offer")) {
      manipulationToPatchMs = now() - started;
    }
    if (isTerminal(frame) && fullSurfaceMs === null) {
      fullSurfaceMs = now() - started;
    }
  }

  return {
    frames,
    latencies: {
      resolutionMs,
      firstSkeletonMs,
      manipulationToPatchMs,
      fullSurfaceMs: fullSurfaceMs ?? now() - started,
    },
  };
}

export interface Percentiles {
  p50: number;
  p95: number;
}

export function percentiles(values: readonly number[]): Percentiles {
  if (values.length === 0) return { p50: 0, p95: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
  return { p50: at(0.5), p95: at(0.95) };
}

export interface LatencySummary {
  resolution: Percentiles;
  fullSurface: Percentiles;
  n: number;
}

export function summarizeLatencies(samples: readonly StageLatencies[]): LatencySummary {
  const resolutionValues = samples.map((s) => s.resolutionMs).filter((v): v is number => v !== null);
  const fullSurfaceValues = samples.map((s) => s.fullSurfaceMs);
  return { resolution: percentiles(resolutionValues), fullSurface: percentiles(fullSurfaceValues), n: samples.length };
}

export interface BudgetCheck {
  ok: boolean;
  violations: string[];
}

export function checkBudgets(summary: LatencySummary, budgets: LatencyBudgets = DEFAULT_LATENCY_BUDGETS): BudgetCheck {
  const violations: string[] = [];
  if (summary.resolution.p95 > budgets.resolutionP95Ms) {
    violations.push(`resolution p95 ${summary.resolution.p95}ms exceeds budget ${budgets.resolutionP95Ms}ms`);
  }
  return { ok: violations.length === 0, violations };
}
