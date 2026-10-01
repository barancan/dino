/**
 * Grounding: "every rendered value traces to a `SourceRef`; one without is a failure,
 * not a rounding error" (milestone brief). `contracts/surface.ts`'s own doc comment on
 * `sourceRefSchema` says the same thing about the engine; this is the eval-side check
 * that a COMPOSER TURN upheld it.
 *
 * `SurfacePatch["updateData"].sources` has three states (`contracts/surface.ts`):
 *   absent        leave provenance at this path untouched — fine ONLY if the path
 *                 already had provenance before this patch (an update to a value
 *                 already traced, not a bare write that was never sourced).
 *   SourceRef[]    sets it — grounded, by construction.
 *   null           clears it explicitly — the developer's own choice, not a failure
 *                 this check can second-guess.
 * A write to a path with NEITHER prior provenance NOR fresh `sources` is the failure
 * this module exists to catch.
 */
import type { SurfacePatch, SurfaceState } from "@dino/core";

export interface GroundingViolation {
  path: string;
  detail: string;
}

export function checkGrounding<I extends string>(
  priorState: SurfaceState<I> | null,
  patches: readonly SurfacePatch<I>[],
): GroundingViolation[] {
  const priorProvenance = priorState?.provenance ?? {};
  const violations: GroundingViolation[] = [];

  for (const patch of patches) {
    if (patch.op !== "updateData") continue;
    if (patch.sources === null) continue; // explicit clear — the developer's call, not ours.
    if (patch.sources && patch.sources.length > 0) continue; // freshly sourced.

    const hadProvenance = (priorProvenance[patch.path]?.length ?? 0) > 0;
    if (!hadProvenance) {
      violations.push({
        path: patch.path,
        detail: "updateData wrote a value with no SourceRef and no prior provenance at this path — ungrounded, not a rounding error",
      });
    }
  }

  return violations;
}

export interface GroundingReport {
  turnsChecked: number;
  violations: GroundingViolation[];
  /** `violations.length === 0`. */
  ok: boolean;
}

export function summarizeGrounding(perTurnViolations: readonly (readonly GroundingViolation[])[]): GroundingReport {
  const violations = perTurnViolations.flat();
  return { turnsChecked: perTurnViolations.length, violations, ok: violations.length === 0 };
}
