import { describe, expect, it } from "vitest";
import { COMPOSE_TOOL_NAME } from "@dino/core/server";
import { runEpisode, runEpisodes, type EpisodeScript } from "./episode";
import { buildLibDino, emptyLibState } from "./fixtures";
import { anthropicToolUseResponse, createFakeAnthropicFetch, createFakeTypesafeFetch } from "./fakeTransport";

function findDuneAnswer() {
  return {
    mode: { choice: "FIND", probabilities: { FIND: 0.92, BORROW: 0.08 }, confidence: 0.92 },
    rung: { choice: "takeover", probabilities: { takeover: 0.8, card: 0.15, text: 0.05 }, confidence: 0.8 },
    continuity: { choice: "extend", probabilities: { extend: 0.9, replace: 0.05, beside: 0.05 }, confidence: 0.9 },
    scope: { choice: "catalog", probabilities: { catalog: 0.95, none: 0.05 }, confidence: 0.95 },
  };
}

function narrowAvailableAnswer() {
  return {
    mode: { choice: "FIND", probabilities: { FIND: 0.9, BORROW: 0.1 }, confidence: 0.9 },
    rung: { choice: "takeover", probabilities: { takeover: 0.75, card: 0.2, text: 0.05 }, confidence: 0.75 },
    continuity: { choice: "extend", probabilities: { extend: 0.95, replace: 0.03, beside: 0.02 }, confidence: 0.95 },
    scope: { choice: "catalog", probabilities: { catalog: 0.97, none: 0.03 }, confidence: 0.97 },
  };
}

function addShelfTablePatches(caption: string) {
  return [
    {
      op: "addComponent" as const,
      id: "shelf-table",
      component: {
        id: "shelf-table",
        type: "ShelfTable",
        props: { id: "shelf-table", caption, records: [{ id: "book-1", primary: "Dune", secondary: "SF-12" }] },
        children: null,
        slot: null,
        provisional: null,
      },
      parent: "root",
      index: null,
    },
  ];
}

function updateShelfTablePatches(caption: string) {
  return [{ op: "updateProps" as const, id: "shelf-table", props: { caption } }];
}

describe("runEpisode", () => {
  it("a two-turn episode: turn 1 adds a ShelfTable, turn 2 narrows the SAME table (no removeComponent)", async () => {
    const classifierFetch = createFakeTypesafeFetch([findDuneAnswer(), narrowAvailableAnswer()]);
    const composerFetch = createFakeAnthropicFetch([
      anthropicToolUseResponse([{ id: "tu_1", name: "search_shelf", input: { query: "Dune" } }]),
      anthropicToolUseResponse([{ id: "tu_2", name: COMPOSE_TOOL_NAME, input: { patches: addShelfTablePatches("Catalog: Dune") } }]),
      anthropicToolUseResponse([{ id: "tu_3", name: "search_shelf", input: {} }]),
      anthropicToolUseResponse([{ id: "tu_4", name: COMPOSE_TOOL_NAME, input: { patches: updateShelfTablePatches("Available only") } }]),
    ]);
    const dino = buildLibDino(classifierFetch, composerFetch);

    const script: EpisodeScript<"FIND" | "BORROW"> = {
      id: "narrow-after-find",
      initialState: emptyLibState(),
      turns: [
        { event: { kind: "utterance", text: "is Dune on the shelf", at: "2026-10-01T00:00:00Z" } },
        {
          event: { kind: "utterance", text: "only the available ones", at: "2026-10-01T00:01:00Z" },
          assert: ({ state, priorState }) => {
            if (!state || !priorState) return "expected both states to exist";
            if (!state.components["shelf-table"]) return "turn 5's question (the ShelfTable) must still be answerable after narrowing";
            if (!priorState.components["shelf-table"]) return "prior state lost its table before this turn even ran";
            return true;
          },
        },
      ],
    };

    const result = await runEpisode(dino, script);
    expect(result.episodeOk).toBe(true);
    expect(result.turns.map((t) => t.ok)).toEqual([true, true]);
    expect(result.turns[1]!.stateAfter!.components["shelf-table"]).toBeDefined();
    expect((result.turns[1]!.stateAfter!.components["shelf-table"]!.props as { caption: string }).caption).toBe("Available only");
  });

  it("a turn that ends in failure makes the episode fail, and is reported with its reason", async () => {
    const dino = buildLibDino(createFakeTypesafeFetch([]), createFakeAnthropicFetch([]));
    // No canned classifier answer queued — the fake transport throws "no more canned
    // responses", which the real SDK/resolver surfaces as a typed failure, never a throw
    // out of runEpisode itself.
    const script: EpisodeScript<"FIND" | "BORROW"> = {
      id: "starved-transport",
      initialState: emptyLibState(),
      turns: [{ event: { kind: "utterance", text: "is Dune on the shelf", at: "2026-10-01T00:00:00Z" } }],
    };
    const result = await runEpisode(dino, script);
    expect(result.episodeOk).toBe(false);
    expect(result.turns[0]!.ok).toBe(false);
    expect(result.turns[0]!.reason).toBeDefined();
  });
});

describe("runEpisodes", () => {
  it("reports turn rate and episode rate SEPARATELY — one bad turn fails its whole episode without zeroing the turn rate", async () => {
    const goodClassifier = createFakeTypesafeFetch([findDuneAnswer(), narrowAvailableAnswer()]);
    const goodComposer = createFakeAnthropicFetch([
      anthropicToolUseResponse([{ id: "tu_1", name: "search_shelf", input: { query: "Dune" } }]),
      anthropicToolUseResponse([{ id: "tu_2", name: COMPOSE_TOOL_NAME, input: { patches: addShelfTablePatches("Catalog: Dune") } }]),
      anthropicToolUseResponse([{ id: "tu_3", name: "search_shelf", input: {} }]),
      anthropicToolUseResponse([{ id: "tu_4", name: COMPOSE_TOOL_NAME, input: { patches: updateShelfTablePatches("Available only") } }]),
    ]);
    const goodDino = buildLibDino(goodClassifier, goodComposer);
    const goodScript: EpisodeScript<"FIND" | "BORROW"> = {
      id: "good",
      initialState: emptyLibState(),
      turns: [
        { event: { kind: "utterance", text: "is Dune on the shelf", at: "2026-10-01T00:00:00Z" } },
        { event: { kind: "utterance", text: "only the available ones", at: "2026-10-01T00:01:00Z" } },
      ],
    };

    // Turn 1 succeeds (one canned answer), turn 2 starves the transport and fails.
    const partialClassifier = createFakeTypesafeFetch([findDuneAnswer()]);
    const partialComposer = createFakeAnthropicFetch([
      anthropicToolUseResponse([{ id: "tu_1", name: "search_shelf", input: { query: "Dune" } }]),
      anthropicToolUseResponse([{ id: "tu_2", name: COMPOSE_TOOL_NAME, input: { patches: addShelfTablePatches("Catalog: Dune") } }]),
    ]);
    const partialDino = buildLibDino(partialClassifier, partialComposer);
    const partialScript: EpisodeScript<"FIND" | "BORROW"> = {
      id: "partial",
      initialState: emptyLibState(),
      turns: [
        { event: { kind: "utterance", text: "is Dune on the shelf", at: "2026-10-01T00:00:00Z" } },
        { event: { kind: "utterance", text: "only the available ones", at: "2026-10-01T00:01:00Z" } },
      ],
    };

    const goodReport = await runEpisodes(goodDino, [goodScript]);
    const partialReport = await runEpisodes(partialDino, [partialScript]);

    expect(goodReport.turnRate).toBe(1);
    expect(goodReport.episodeRate).toBe(1);

    expect(partialReport.turnRate).toBe(0.5); // 1 of 2 turns ok
    expect(partialReport.episodeRate).toBe(0); // the episode itself still failed
    expect(partialReport.turnRate).toBeGreaterThan(partialReport.episodeRate);
  });
});
