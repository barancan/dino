import type { SurfaceState } from "@/contracts/surface";

/** Sentinel meaning "not tied to a specific data scope" — always offered so
 *  the model has a legitimate way to say "none of these". */
export const NO_SCOPE = "none";

const MAX_SCOPE_CANDIDATES = 8;

/**
 * Candidate labels for the `scope` Choice question: every pack id referenced
 * in the surface's provenance (see src/contracts/surface.ts — provenance is
 * the only place a pack id lives on SurfaceState), most-referenced first, plus
 * the `NO_SCOPE` sentinel.
 *
 * The resolver does not own a pack registry (that's Agent E/pack.ts territory)
 * and deliberately does not import one — the candidate set is derived purely
 * from the state it was already handed, never from a side channel. This is a
 * design decision the implementation spec left open; see the final report.
 */
export function deriveScopeCandidates(state: SurfaceState | null): string[] {
  if (!state) return [NO_SCOPE];
  const counts = new Map<string, number>();
  for (const refs of Object.values(state.provenance)) {
    for (const ref of refs) {
      counts.set(ref.packId, (counts.get(ref.packId) ?? 0) + 1);
    }
  }
  const ranked = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([packId]) => packId)
    .slice(0, MAX_SCOPE_CANDIDATES);
  return ranked.length > 0 ? [...ranked, NO_SCOPE] : [NO_SCOPE];
}
