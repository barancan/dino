import { performance } from "node:perf_hooks";
import type { SurfaceState } from "@/contracts/surface";
import { applyPatch } from "@/surface";
import { catalog } from "@/ui";
import type { CredentialSource } from "./credential-sources";
import { runCorpus } from "./resolver-harness";
import type { LabeledUtterance } from "../corpus/utterances";
import { catalogValidator } from "./catalog-validator";

/**
 * Spec item 3: "Latency, per stage, not global: resolution p95 <100ms ·
 * manipulation→patch <50ms · first skeleton <1.5s · full surface <4s."
 *
 * Two of the four stages are measurable today against real code with no
 * stand-in:
 *   - `resolution`: the real `resolveIntent` round trip. Needs a live Jev
 *     credential to mean anything about the vendor's actual latency; see
 *     `measureResolutionLatency`'s `note` when one isn't configured.
 *   - `manipulationToPatch`: fully real and network-free — a real
 *     `ManipulationSpec.fastPath` from the real catalog, through the real
 *     `applyPatch` reducer. This is the `<50ms` claim, verbatim.
 *
 * The other two stages (`firstSkeleton`, `fullSurface`) are the composer
 * (F) and shell (G) producing and painting a surface — neither package
 * exists in this worktree yet (see the final report), so they're reported
 * as `null` with a reason rather than a fabricated number.
 */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)]!;
}

export interface StageLatency {
  stage: string;
  budgetMs: number | null;
  p50: number | null;
  p95: number | null;
  n: number;
  withinBudget: boolean | null;
  note?: string;
}

export async function measureResolutionLatency(
  items: readonly LabeledUtterance[],
  source: CredentialSource,
): Promise<StageLatency> {
  if (!source.live) {
    return {
      stage: "resolution",
      budgetMs: 100,
      p50: null,
      p95: null,
      n: 0,
      withinBudget: null,
      note: "no live typesafe credential configured in this environment — see Docs/resolver.md; set TYPESAFE_API_KEY to measure for real",
    };
  }
  const results = await runCorpus(items, { credentialStore: source.store });
  const latencies = results.map((r) => r.latencyMs);
  const p95 = percentile(latencies, 95);
  return {
    stage: "resolution",
    budgetMs: 100,
    p50: percentile(latencies, 50),
    p95,
    n: latencies.length,
    withinBudget: p95 !== null ? p95 < 100 : null,
  };
}

/** Real fastPath + real reducer, in-process, no network — matches the "the
 *  cheap path" description in `src/contracts/component.ts`. */
export function measureManipulationToPatch(runs = 200): StageLatency {
  const state: SurfaceState = {
    id: "latency-eval",
    mode: "LOCATE",
    root: "list",
    components: {
      list: {
        id: "list",
        type: "RecordList",
        props: { id: "list", caption: "Issues", records: [{ id: "issue-101", primary: "DINO-101" }] },
      },
    },
    data: {},
    provenance: {},
    revision: 0,
  };
  const spec = catalog.get("RecordList");
  if (!spec?.manipulations) throw new Error("RecordList spec or its manipulations are missing from the catalog");
  const sortManipulation = spec.manipulations.find((m) => m.action === "sort");
  if (!sortManipulation?.fastPath) throw new Error("RecordList's sort manipulation has no fastPath");

  const durations: number[] = [];
  for (let i = 0; i < runs; i++) {
    const direction = i % 2 === 0 ? "asc" : "desc";
    const startedAt = performance.now();
    const patches = sortManipulation.fastPath({ componentId: "list", column: "primary", direction }, state);
    if (!patches) throw new Error("expected fastPath to return patches, got null");
    for (const patch of patches) {
      const result = applyPatch(state, patch, catalogValidator());
      if (!result.ok) throw new Error(`fastPath patch failed to apply: ${result.error}`);
    }
    durations.push(performance.now() - startedAt);
  }

  const p95 = percentile(durations, 95);
  return {
    stage: "manipulationToPatch",
    budgetMs: 50,
    p50: percentile(durations, 50),
    p95,
    n: durations.length,
    withinBudget: p95 !== null ? p95 < 50 : null,
  };
}

export function unmeasurableStage(stage: string, budgetMs: number, blockedOn: string): StageLatency {
  return { stage, budgetMs, p50: null, p95: null, n: 0, withinBudget: null, note: `blocked on ${blockedOn} — not merged in this worktree` };
}
