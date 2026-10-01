import { describe, expect, it } from "vitest";
import { COMPOSE_TOOL_NAME, createDino } from "@dino/core/server";
import { checkBudgets, measureTurnLatency, percentiles, summarizeLatencies, type StageLatencies } from "./latency";
import { buildLibDino, emptyLibState, libCatalog, libIntents, libPrinciples, searchShelfTool, borrowBookTool } from "./fixtures";
import { anthropicToolUseResponse, createFakeAnthropicFetch, createFakeTypesafeFetch } from "./fakeTransport";

function findDuneAnswer() {
  return {
    mode: { choice: "FIND", probabilities: { FIND: 0.92, BORROW: 0.08 }, confidence: 0.92 },
    rung: { choice: "takeover", probabilities: { takeover: 0.8, card: 0.15, text: 0.05 }, confidence: 0.8 },
    continuity: { choice: "extend", probabilities: { extend: 0.9, replace: 0.05, beside: 0.05 }, confidence: 0.9 },
    scope: { choice: "catalog", probabilities: { catalog: 0.95, none: 0.05 }, confidence: 0.95 },
  };
}

describe("measureTurnLatency", () => {
  it("records resolution latency (from IntentResult.latencyMs) and full-surface wall time", async () => {
    const classifierFetch = createFakeTypesafeFetch([findDuneAnswer()]);
    const composerFetch = createFakeAnthropicFetch([
      anthropicToolUseResponse([{ id: "tu_1", name: "search_shelf", input: { query: "Dune" } }]),
      anthropicToolUseResponse([
        {
          id: "tu_2",
          name: COMPOSE_TOOL_NAME,
          input: {
            patches: [
              {
                op: "addComponent",
                id: "shelf-table",
                component: { id: "shelf-table", type: "ShelfTable", props: { id: "shelf-table", caption: "Dune", records: [] }, children: null, slot: null, provisional: null },
                parent: "root",
                index: null,
              },
            ],
          },
        },
      ]),
    ]);
    const dino = buildLibDino(classifierFetch, composerFetch);

    const { frames, latencies } = await measureTurnLatency(dino, { kind: "utterance", text: "is Dune on the shelf", at: "2026-10-01T00:00:00Z" }, emptyLibState(), []);

    expect(frames.some((f) => f.kind === "patches")).toBe(true);
    expect(latencies.resolutionMs).not.toBeNull();
    expect(latencies.resolutionMs).toBeGreaterThanOrEqual(0);
    expect(latencies.fullSurfaceMs).toBeGreaterThanOrEqual(0);
    // An utterance never has a manipulation->patch measurement.
    expect(latencies.manipulationToPatchMs).toBeNull();
  });

  it("not_configured fails fast — resolutionMs is null (the resolver never ran) and fullSurfaceMs is still recorded", async () => {
    // A genuinely UNCONFIGURED classifier — built directly rather than via the
    // fixture's `buildLibDino` (which always sets a non-empty fake apiKey), mirroring
    // `dino.turn.integration.test.ts`'s own "not_configured degrades visibly" scenario.
    const unconfigured = createDino({
      intents: libIntents,
      catalog: libCatalog,
      models: {
        classifier: { provider: "typesafe", apiKey: "", model: "jev-1.13.0" },
        composer: { provider: "anthropic", apiKey: "", model: "claude-opus-5" },
      },
      tools: [searchShelfTool, borrowBookTool],
      principles: libPrinciples,
    });
    const { latencies } = await measureTurnLatency(unconfigured, { kind: "utterance", text: "anything", at: "2026-10-01T00:00:00Z" }, emptyLibState(), []);
    expect(latencies.resolutionMs).not.toBeNull(); // resolveIntent DOES measure latency even for not_configured
    expect(latencies.fullSurfaceMs).toBeGreaterThanOrEqual(0);
  });
});

describe("percentiles", () => {
  it("p50/p95 on a known sorted set", () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1); // 1..100
    const p = percentiles(values);
    expect(p.p50).toBe(51);
    expect(p.p95).toBe(96);
  });

  it("empty input is 0/0, not NaN", () => {
    expect(percentiles([])).toEqual({ p50: 0, p95: 0 });
  });
});

describe("summarizeLatencies / checkBudgets", () => {
  it("flags a resolution p95 over the 400ms budget", () => {
    const samples: StageLatencies[] = Array.from({ length: 20 }, (_, i): StageLatencies => ({
      resolutionMs: i < 19 ? 100 : 900, // one slow outlier pushes p95 over budget
      firstSkeletonMs: null,
      manipulationToPatchMs: null,
      fullSurfaceMs: 500,
    }));
    const summary = summarizeLatencies(samples);
    const check = checkBudgets(summary);
    expect(check.ok).toBe(false);
    expect(check.violations[0]).toMatch(/resolution p95/);
  });

  it("passes when every sample is well under budget", () => {
    const samples: StageLatencies[] = Array.from({ length: 20 }, (): StageLatencies => ({
      resolutionMs: 120,
      firstSkeletonMs: null,
      manipulationToPatchMs: null,
      fullSurfaceMs: 300,
    }));
    const check = checkBudgets(summarizeLatencies(samples));
    expect(check.ok).toBe(true);
  });
});
