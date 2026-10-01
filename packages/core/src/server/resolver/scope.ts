import type { IntentCriteria } from "../../contracts/intent";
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

/**
 * Task #22 (`Docs/06-runtime-design.md`, M5): the resolver's `scope` Choice used to send
 * bare scope names (`{ pantry: null }`) — the same "literal reading" failure mode as the
 * old rung question (`README.md`'s "Writing criteria"). Jev has no idea what "pantry" or
 * "recipes" means beyond the label string.
 *
 * `what` comes from the DESCRIPTIONS of the tools that declare the scope — the developer
 * already wrote these for the composer's tool listing, so a scope is self-documenting
 * from the same source of truth rather than a second, parallel copy the developer has to
 * keep in sync by hand. Multiple tools sharing a scope contribute distinct sentences,
 * joined; `examples` is populated only when a tool's own description text supplies one
 * (none of the pantry tools do today, so it stays empty — fabricating examples the tool
 * author didn't write would be worse than omitting the field).
 */
export function describeScopeCandidates(
  scopeCandidates: readonly string[],
  tools: readonly AnyTool[],
): Record<string, IntentCriteria> {
  const byScope = new Map<string, string[]>();
  for (const tool of tools) {
    for (const scope of tool.scopes ?? []) {
      const descriptions = byScope.get(scope) ?? [];
      if (tool.description && !descriptions.includes(tool.description)) descriptions.push(tool.description);
      byScope.set(scope, descriptions);
    }
  }

  const out: Record<string, IntentCriteria> = {};
  for (const candidate of scopeCandidates) {
    if (candidate === NO_SCOPE) {
      out[candidate] = "Not tied to any particular data scope.";
      continue;
    }
    const descriptions = byScope.get(candidate);
    // A scope can be a candidate purely from surface provenance (a prior
    // turn's tool no longer configured this turn) — fall back to the bare
    // label rather than claim a description that doesn't exist.
    out[candidate] = descriptions && descriptions.length > 0 ? { what: descriptions.join(" ") } : candidate;
  }
  return out;
}
