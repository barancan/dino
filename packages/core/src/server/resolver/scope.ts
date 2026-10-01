import type { SurfaceState } from "../../contracts/surface";
import type { AnyTool } from "../../contracts/tool";

/** Sentinel meaning "not tied to a specific data scope" — always offered so
 *  the model has a legitimate way to say "none of these". */
export const NO_SCOPE = "none";

const MAX_SCOPE_CANDIDATES = 8;

/**
 * Candidate labels for the resolver's `scope` Choice question.
 *
 * REWRITTEN from `feature/poc-implementation`'s `src/resolver/scope.ts`
 * (`Docs/06-runtime-design.md`, "What moves"). The old version derived
 * candidates purely from `SurfaceState.provenance`'s `packId`s, because the
 * resolver had no notion of a developer-supplied tool registry. This
 * milestone's design is explicit: "resolver scope candidates = union of
 * `tool.scopes` ∪ provenance scopes ∪ `NO_SCOPE`" — tools are the source of
 * truth for what scopes even exist (data sources are not a dino concept),
 * and provenance on the current surface is added so a scope already in play
 * stays a candidate even if no configured tool still advertises it.
 *
 * Ranked by provenance reference count first (most-active scope first,
 * preserving the old ranking signal), then any tool scope not yet seen, in
 * `tools` order.
 */
export function deriveScopeCandidates<I extends string>(
  state: SurfaceState<I> | null,
  tools: readonly AnyTool[],
): string[] {
  const counts = new Map<string, number>();
  if (state) {
    // A SourceRef names the TOOL that produced the record. Scopes are the tool's
    // declared scopes — a different namespace. Map through the tool; never mix them.
    const byName = new Map(tools.map((t) => [t.name, t] as const));
    for (const refs of Object.values(state.provenance)) {
      for (const ref of refs) {
        for (const scope of byName.get(ref.sourceId)?.scopes ?? []) {
          counts.set(scope, (counts.get(scope) ?? 0) + 1);
        }
      }
    }
  }

  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([sourceId]) => sourceId);

  const seen = new Set(ranked);
  for (const tool of tools) {
    // M3: `ActionTool.scopes` is optional, unlike `FetchTool.scopes`.
    for (const scope of tool.scopes ?? []) {
      if (!seen.has(scope)) {
        seen.add(scope);
        ranked.push(scope);
      }
    }
  }

  const capped = ranked.slice(0, MAX_SCOPE_CANDIDATES);
  return [...capped, NO_SCOPE];
}
