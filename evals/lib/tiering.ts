import type { ComponentCatalog, ComponentTier } from "@/contracts/component";
import type { SurfaceState } from "@/contracts/surface";
import { catalog as realCatalog } from "@/ui";

/**
 * Spec item 4: "record the T1/T2/T3 split per session. Synthesis rate is
 * the long-run health metric and should trend toward zero."
 *
 * Tier comes from two places on a `SurfaceComponent`, checked in order:
 *   1. `provisional: true` is the contract's own Tier-3 marker
 *      (`src/contracts/surface.ts`: "Tier 3 output, sandboxed and awaiting
 *      promotion") — authoritative regardless of catalog membership, since a
 *      provisional component may not be in the catalog at all yet.
 *   2. Otherwise, the type's tier as declared by its `ComponentSpec` in the
 *      catalog. A type absent from the catalog and not marked provisional is
 *      a genuine anomaly — counted separately as "unknown" rather than
 *      silently folded into a tier, since that would hide a bug the composer
 *      (once it exists) should never be able to produce.
 */
export interface TierSplit {
  tier1: number;
  tier2: number;
  tier3: number;
  unknown: number;
  total: number;
  /** tier3 / total, excluding unknowns from the denominator's numerator but
   *  not the denominator itself — this is the number that should trend to 0. */
  synthesisRate: number | null;
}

export function tierSplit(state: SurfaceState, catalog: ComponentCatalog = realCatalog): TierSplit {
  let tier1 = 0;
  let tier2 = 0;
  let tier3 = 0;
  let unknown = 0;

  for (const component of Object.values(state.components)) {
    if (component.provisional) {
      tier3 += 1;
      continue;
    }
    const spec = catalog.get(component.type);
    if (!spec) {
      unknown += 1;
      continue;
    }
    const tier: ComponentTier = spec.tier;
    if (tier === 1) tier1 += 1;
    else if (tier === 2) tier2 += 1;
    else tier3 += 1;
  }

  const total = tier1 + tier2 + tier3 + unknown;
  return { tier1, tier2, tier3, unknown, total, synthesisRate: total > 0 ? tier3 / total : null };
}

/** Aggregates several sessions' splits into one report — what
 *  `evals/lib/report.ts` actually renders. */
export function aggregateTierSplits(splits: readonly TierSplit[]): TierSplit {
  const sum = splits.reduce(
    (acc, s) => ({ tier1: acc.tier1 + s.tier1, tier2: acc.tier2 + s.tier2, tier3: acc.tier3 + s.tier3, unknown: acc.unknown + s.unknown }),
    { tier1: 0, tier2: 0, tier3: 0, unknown: 0 },
  );
  const total = sum.tier1 + sum.tier2 + sum.tier3 + sum.unknown;
  return { ...sum, total, synthesisRate: total > 0 ? sum.tier3 / total : null };
}
