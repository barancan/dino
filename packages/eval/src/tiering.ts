/**
 * T1/T2/T3 split per session (ADR 0004, `Docs/decisions/0004-three-tier-components.md`):
 *
 *   T1  Match       retrieval over the catalog — the composer picks an existing
 *                   component type and places it.
 *   T2  Extend      configure/compose what's already on the surface — props-only
 *                   changes against a component that already exists.
 *   T3  Synthesize  deferred this milestone (out of scope — "no new Tier 3 synthesis
 *                   seam is built here"). ALWAYS ZERO: nothing in M0–M5 ever sets
 *                   `SurfaceComponent.provisional`, the flag Tier 3 output would carry
 *                   (`contracts/surface.ts`'s own doc comment: "Tier 3 output,
 *                   sandboxed and awaiting promotion. Deferred; the flag is kept so the
 *                   seam exists.") — T3 is 0 by construction, not by observation.
 *
 * T1 vs T2 is a HEURISTIC over the emitted patch shape, not a classifier the system
 * runs — there is no separate "which tier did you use" signal anywhere in the
 * contracts to read off. A turn that introduces a NEW component (`addComponent`) is
 * counted T1 (a catalog match placed); a turn that only reconfigures what is already
 * on screen (`updateProps`/`updateData` with no `addComponent`) is counted T2 (an
 * extend). This is a simplification, documented as one rather than presented as a
 * measured ground truth the system doesn't actually have.
 *
 * Only CANVAS turns (a `"patches"`/`"offer"` frame) count — a `text`-rung turn never
 * touches a component at all, so it isn't a tier of anything; it's excluded from the
 * split, not silently folded into T2.
 */
import type { SurfacePatch, TurnFrame } from "@dino/core";

export type ComponentTier = "T1" | "T2" | "T3";

export function classifyTurnTier<I extends string>(frames: readonly TurnFrame<I>[]): ComponentTier | null {
  const canvasFrame = frames.find((f): f is Extract<TurnFrame<I>, { kind: "patches" | "offer" }> => f.kind === "patches" || f.kind === "offer");
  if (!canvasFrame) return null;
  return classifyPatchesTier(canvasFrame.patches);
}

export function classifyPatchesTier<I extends string>(patches: readonly SurfacePatch<I>[]): ComponentTier {
  if (patches.some((p) => p.op === "addComponent" && p.component.provisional === true)) return "T3";
  if (patches.some((p) => p.op === "addComponent")) return "T1";
  return "T2";
}

export interface TierSplit {
  T1: number;
  T2: number;
  T3: number;
  /** Turns excluded from the split entirely (prose/failure — never touched a canvas). */
  excluded: number;
  total: number;
  note: string;
}

const NOTE = "T3 is 0 by construction: Tier 3 synthesis is out of M5's scope and nothing sets SurfaceComponent.provisional yet. T1/T2 are a heuristic over patch shape (addComponent => T1 match, props/data-only => T2 extend), not a measured system signal.";

export function tierSplit<I extends string>(perTurnFrames: readonly (readonly TurnFrame<I>[])[]): TierSplit {
  const split: TierSplit = { T1: 0, T2: 0, T3: 0, excluded: 0, total: perTurnFrames.length, note: NOTE };
  for (const frames of perTurnFrames) {
    const tier = classifyTurnTier(frames);
    if (tier === null) split.excluded += 1;
    else split[tier] += 1;
  }
  return split;
}
