import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyBatch, createCatalogMeta, createCatalogValidator, dispatchManipulation, isIntentFailure, type SurfaceState, type TurnFrame } from "@dino/core";
import { COMPOSE_TOOL_NAME, PROSE_TOOL_NAME, createDino } from "@dino/core/server";
import { intents, type Intent } from "./dino.intents";
import { layout } from "./dino.layout";
import { catalogMeta, dino, principles, searchPantryTool, expiringItemsTool, searchRecipesTool, adjustStockTool, addToShoppingListTool } from "./dino.config";
import { pantryTableMeta } from "./components/PantryTable.meta";
import { answerMeta } from "./components/Answer.meta";
import { stockTileMeta } from "./components/StockTile.meta";
import { recipeCardMeta, type RecipeCardProps } from "./components/RecipeCard.meta";
import { __resetPantryCacheForTests } from "./lib/pantry";

/**
 * Level 1 of M1's "done when" (Docs/06-runtime-design.md): drives
 * `dino.turn()` with a FAKE HTTP TRANSPORT under the REAL
 * `@anthropic-ai/sdk` and the REAL `@typesafe-ai/sdk` clients — not a
 * hand-rolled interface mock of either SDK. `models.classifier.fetch` /
 * `models.composer.fetch` are exactly the seam `createJevCaller` and the
 * composer's `Anthropic` client already accept for this purpose.
 *
 * Turn 1: "do we have paprika" -> the composer calls `search_pantry` ->
 * emits patches -> a `PantryTable` (the example's wrapped `RecordList`)
 * appears.
 * Turn 2: "only things expiring this week" -> the composer emits
 * `updateProps`/`updateData` patches against the SAME component and
 * **no `removeComponent`** on it — the thesis (accumulate, don't
 * regenerate) on a non-PM domain.
 */

// ---------------------------------------------------------------------
// Fake Anthropic transport: canned SSE over a fake `fetch`.
// ---------------------------------------------------------------------

function sseFrame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function anthropicToolUseResponse(blocks: Array<{ id: string; name: string; input: unknown }>): Response {
  const lines: string[] = [];
  lines.push(
    sseFrame("message_start", {
      type: "message_start",
      message: {
        id: "msg_fake",
        type: "message",
        role: "assistant",
        content: [],
        model: "claude-opus-5",
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 0 },
      },
    }),
  );
  blocks.forEach((block, index) => {
    lines.push(
      sseFrame("content_block_start", {
        type: "content_block_start",
        index,
        content_block: { type: "tool_use", id: block.id, name: block.name, input: {} },
      }),
    );
    lines.push(
      sseFrame("content_block_delta", {
        type: "content_block_delta",
        index,
        delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input) },
      }),
    );
    lines.push(sseFrame("content_block_stop", { type: "content_block_stop", index }));
  });
  lines.push(sseFrame("message_delta", { type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 20 } }));
  lines.push(sseFrame("message_stop", { type: "message_stop" }));
  return new Response(lines.join(""), { status: 200, headers: { "content-type": "text/event-stream" } });
}

/** Returns canned SSE responses from a queue, in order — one per
 *  `messages.stream()` call the composer loop makes. */
function createFakeAnthropicFetch(responses: Response[]): typeof fetch {
  let i = 0;
  return (async () => {
    if (i >= responses.length) throw new Error("fake anthropic transport: no more canned responses");
    return responses[i++];
  }) as typeof fetch;
}

/** Same as `createFakeAnthropicFetch`, but also records each request's
 *  parsed JSON body — for M3's (f): "every action tool's wire schema lacks
 *  `eager_input_streaming`", which needs to inspect what was actually sent
 *  to Anthropic, not just the canned response. */
function createRecordingFakeAnthropicFetch(responses: Response[]): { fetch: typeof fetch; requests: Record<string, unknown>[] } {
  let i = 0;
  const requests: Record<string, unknown>[] = [];
  const impl = (async (_url: unknown, init?: RequestInit) => {
    if (init?.body && typeof init.body === "string") requests.push(JSON.parse(init.body) as Record<string, unknown>);
    if (i >= responses.length) throw new Error("fake anthropic transport: no more canned responses");
    return responses[i++];
  }) as typeof fetch;
  return { fetch: impl, requests };
}

// ---------------------------------------------------------------------
// Fake classifier transport: canned systemOne JSON over a fake `fetch`.
// ---------------------------------------------------------------------

function createFakeTypesafeFetch(answers: Array<Record<string, unknown>>): typeof fetch {
  let i = 0;
  return (async () => {
    if (i >= answers.length) throw new Error("fake classifier transport: no more canned responses");
    const answer = answers[i++];
    return Response.json({ model: "jev-1.13.0", answers: answer, usage: { input_tokens: 5, output_tokens: 5 } });
  }) as typeof fetch;
}

const findPaprikaAnswer = {
  mode: { choice: "FIND", probabilities: { FIND: 0.92, PLAN: 0.05, RESTOCK: 0.03 }, confidence: 0.92 },
  rung: { choice: "takeover", probabilities: { takeover: 0.8, card: 0.15, text: 0.05 }, confidence: 0.8 },
  continuity: { choice: "extend", probabilities: { extend: 0.9, replace: 0.05, beside: 0.05 }, confidence: 0.9 },
  scope: { choice: "pantry", probabilities: { pantry: 0.95, none: 0.05 }, confidence: 0.95 },
};

const expiringSoonAnswer = {
  mode: { choice: "RESTOCK", probabilities: { RESTOCK: 0.88, FIND: 0.1, PLAN: 0.02 }, confidence: 0.88 },
  rung: { choice: "takeover", probabilities: { takeover: 0.75, card: 0.2, text: 0.05 }, confidence: 0.75 },
  continuity: { choice: "extend", probabilities: { extend: 0.95, replace: 0.03, beside: 0.02 }, confidence: 0.95 },
  scope: { choice: "pantry", probabilities: { pantry: 0.97, none: 0.03 }, confidence: 0.97 },
};

function initialState(): SurfaceState<Intent> {
  return {
    id: "s0",
    mode: "FIND",
    root: "root",
    components: {
      root: { id: "root", type: "Answer", props: { blocks: [{ kind: "paragraph", inline: [{ text: "Ask about the pantry." }] }] } },
    },
    data: {},
    provenance: {},
    revision: 0,
  };
}

function buildDino(classifierFetch: typeof fetch, composerFetch: typeof fetch) {
  return createDino<Intent>({
    intents,
    catalog: catalogMeta,
    models: {
      classifier: { provider: "typesafe", apiKey: "test-classifier-key", model: "jev-1.13.0", fetch: classifierFetch },
      composer: { provider: "anthropic", apiKey: "test-composer-key", model: "claude-opus-5", fetch: composerFetch },
    },
    tools: [searchPantryTool, expiringItemsTool, searchRecipesTool],
    principles,
  });
}

/** Same as `buildDino`, with the two M3 action tools also configured — a
 *  SEPARATE `Dino` instance per test (each with its own in-memory
 *  `ProposalStore`), same "fresh fake transports per `it`" discipline the
 *  M1/M2 scenarios above already use. */
function buildDinoWithActions(classifierFetch: typeof fetch, composerFetch: typeof fetch) {
  return createDino<Intent>({
    intents,
    catalog: catalogMeta,
    models: {
      classifier: { provider: "typesafe", apiKey: "test-classifier-key", model: "jev-1.13.0", fetch: classifierFetch },
      composer: { provider: "anthropic", apiKey: "test-composer-key", model: "claude-opus-5", fetch: composerFetch },
    },
    tools: [searchPantryTool, expiringItemsTool, searchRecipesTool, adjustStockTool, addToShoppingListTool],
    principles,
  });
}

const PANTRY_DATA_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "pantry.json");

/** rung "text" — a `cook`/one-fact-answer turn that proposes actions and
 *  answers in prose, carrying `proposals[]` as approval chips
 *  (Docs/06-runtime-design.md, "The tools inversion"). */
const textRungFindAnswer = {
  mode: { choice: "FIND", probabilities: { FIND: 0.9, PLAN: 0.05, RESTOCK: 0.05 }, confidence: 0.9 },
  rung: { choice: "text", probabilities: { text: 0.85, card: 0.1, takeover: 0.05 }, confidence: 0.85 },
  continuity: { choice: "extend", probabilities: { extend: 0.9, replace: 0.05, beside: 0.05 }, confidence: 0.9 },
  scope: { choice: "pantry", probabilities: { pantry: 0.9, none: 0.1 }, confidence: 0.9 },
};

const textRungCookAnswer = {
  mode: { choice: "PLAN", probabilities: { PLAN: 0.9, FIND: 0.05, RESTOCK: 0.05 }, confidence: 0.9 },
  rung: { choice: "text", probabilities: { text: 0.85, card: 0.1, takeover: 0.05 }, confidence: 0.85 },
  continuity: { choice: "extend", probabilities: { extend: 0.9, replace: 0.05, beside: 0.05 }, confidence: 0.9 },
  scope: { choice: "pantry", probabilities: { pantry: 0.9, none: 0.1 }, confidence: 0.9 },
};

/** A RESTOCK surface shaped like `dino.config.ts`'s own cold start —
 *  `pantry-table` in `main`, `stock-tile` in `status` — used as the
 *  starting `state` for the M2 scenarios below. */
function restockState(): SurfaceState<Intent> {
  return {
    id: "cold-start",
    mode: "RESTOCK",
    root: "root",
    components: {
      root: { id: "root", type: "Root", props: {}, children: ["pantry-table", "stock-tile"] },
      "pantry-table": {
        id: "pantry-table",
        type: "PantryTable",
        props: { id: "pantry-table", caption: "Expiring within 7 days", records: [{ id: "cumin-1", primary: "Cumin", secondary: "1 jars · expires 2026-10-03 · Spice Rack" }] },
        slot: "main",
      },
      "stock-tile": {
        id: "stock-tile",
        type: "StockTile",
        props: { id: "stock-tile", label: "Expiring within 7 days", value: 1, status: "good" },
        slot: "status",
      },
    },
    data: { records: { pantry: { "cumin-1": { qty: 1, unit: "jars", expiresAt: "2026-10-03", location: "Spice Rack" } } } },
    provenance: { "/records/pantry/cumin-1": [{ sourceId: "search_pantry", recordId: "cumin-1", label: "Cumin" }] },
    revision: 0,
  };
}

async function collectFrames<I extends string>(gen: AsyncGenerator<TurnFrame<I>>): Promise<TurnFrame<I>[]> {
  const out: TurnFrame<I>[] = [];
  for await (const frame of gen) out.push(frame);
  return out;
}

describe("dino.turn() over a fake Anthropic + fake classifier transport", () => {
  it('turn 1: "do we have paprika" — the composer calls search_pantry, then emits patches that add a PantryTable', async () => {
    const classifierFetch = createFakeTypesafeFetch([findPaprikaAnswer]);
    const composerFetch = createFakeAnthropicFetch([
      anthropicToolUseResponse([{ id: "tu_1", name: "search_pantry", input: { query: "paprika" } }]),
      anthropicToolUseResponse([
        {
          id: "tu_2",
          name: COMPOSE_TOOL_NAME,
          input: {
            patches: [
              {
                op: "addComponent",
                id: "pantry-table",
                component: {
                  id: "pantry-table",
                  type: "PantryTable",
                  props: {
                    id: "pantry-table",
                    caption: "Pantry search: paprika",
                    records: [{ id: "paprika-1", primary: "Paprika", secondary: "3 jars · Spice Rack" }],
                  },
                  children: null,
                  slot: null,
                  provisional: null,
                },
                parent: "root",
                index: null,
              },
              {
                op: "updateData",
                path: "/records/pantry/paprika-1",
                value: { qty: 3, unit: "jars", location: "Spice Rack" },
                sources: [{ sourceId: "search_pantry", recordId: "paprika-1", label: "Paprika", href: null }],
              },
            ],
          },
        },
      ]),
    ]);

    const dino = buildDino(classifierFetch, composerFetch);
    const frames = await collectFrames(dino.turn({ kind: "utterance", text: "do we have paprika", at: "2026-09-30T09:00:00Z" }, initialState(), []));

    const resolveFrame = frames.find((f) => f.kind === "resolve");
    expect(resolveFrame && !isIntentFailure(resolveFrame.outcome) && resolveFrame.outcome.mode.choice).toBe("FIND");

    const toolCallFrame = frames.find((f) => f.kind === "tool_call");
    expect(toolCallFrame && toolCallFrame.kind === "tool_call" && toolCallFrame.name).toBe("search_pantry");

    const toolResultFrame = frames.find((f) => f.kind === "tool_result");
    expect(toolResultFrame && toolResultFrame.kind === "tool_result" && toolResultFrame.recordCount).toBeGreaterThan(0);

    const patchesFrame = frames.find((f) => f.kind === "patches");
    expect(patchesFrame).toBeDefined();
    if (!patchesFrame || patchesFrame.kind !== "patches") throw new Error("expected a patches frame");

    const validator = createCatalogValidator(catalogMeta);
    const result = applyBatch(initialState(), patchesFrame.patches, validator);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);

    expect(result.state.components["pantry-table"]).toBeDefined();
    expect(result.state.components["pantry-table"]!.type).toBe("PantryTable");
    expect(result.state.components.root!.children).toContain("pantry-table");
  });

  it('turn 2: "only things expiring this week" — updates the existing PantryTable, no removeComponent', async () => {
    // Build turn 1's resulting state directly (independent of the previous
    // test's return value — each `it` gets its own fake transports).
    const classifierFetch1 = createFakeTypesafeFetch([findPaprikaAnswer]);
    const composerFetch1 = createFakeAnthropicFetch([
      anthropicToolUseResponse([{ id: "tu_1", name: "search_pantry", input: { query: "paprika" } }]),
      anthropicToolUseResponse([
        {
          id: "tu_2",
          name: COMPOSE_TOOL_NAME,
          input: {
            patches: [
              {
                op: "addComponent",
                id: "pantry-table",
                component: {
                  id: "pantry-table",
                  type: "PantryTable",
                  props: { id: "pantry-table", caption: "Pantry search: paprika", records: [{ id: "paprika-1", primary: "Paprika" }] },
                  children: null,
                  slot: null,
                  provisional: null,
                },
                parent: "root",
                index: null,
              },
            ],
          },
        },
      ]),
    ]);
    const dino1 = buildDino(classifierFetch1, composerFetch1);
    const turn1Frames = await collectFrames(dino1.turn({ kind: "utterance", text: "do we have paprika", at: "2026-09-30T09:00:00Z" }, initialState(), []));
    const turn1Patches = turn1Frames.find((f) => f.kind === "patches");
    if (!turn1Patches || turn1Patches.kind !== "patches") throw new Error("turn 1 did not emit patches");
    const validator = createCatalogValidator(catalogMeta);
    const afterTurn1 = applyBatch(initialState(), turn1Patches.patches, validator);
    if (!afterTurn1.ok) throw new Error(afterTurn1.error);

    // Turn 2: narrows the SAME table — updateProps + updateData only.
    const classifierFetch2 = createFakeTypesafeFetch([expiringSoonAnswer]);
    const composerFetch2 = createFakeAnthropicFetch([
      anthropicToolUseResponse([{ id: "tu_3", name: "search_pantry", input: {} }]),
      anthropicToolUseResponse([
        {
          id: "tu_4",
          name: COMPOSE_TOOL_NAME,
          input: {
            patches: [
              {
                op: "updateProps",
                id: "pantry-table",
                props: {
                  caption: "Expiring this week",
                  records: [{ id: "cumin-1", primary: "Cumin", secondary: "expires in 3 days" }],
                },
              },
              {
                op: "updateData",
                path: "/records/pantry/cumin-1",
                value: { qty: 1, unit: "jars", location: "Spice Rack", expiresAt: "2026-10-03" },
                sources: [{ sourceId: "search_pantry", recordId: "cumin-1", label: "Cumin", href: null }],
              },
            ],
          },
        },
      ]),
    ]);
    const dino2 = buildDino(classifierFetch2, composerFetch2);
    const turn2Frames = await collectFrames(
      dino2.turn(
        { kind: "utterance", text: "only things expiring this week", at: "2026-09-30T09:05:00Z" },
        afterTurn1.state as SurfaceState<Intent>,
        ["FIND"],
      ),
    );

    const resolveFrame = turn2Frames.find((f) => f.kind === "resolve");
    expect(resolveFrame && !isIntentFailure(resolveFrame.outcome) && resolveFrame.outcome.continuity.choice).toBe("extend");

    const turn2Patches = turn2Frames.find((f) => f.kind === "patches");
    if (!turn2Patches || turn2Patches.kind !== "patches") throw new Error("turn 2 did not emit patches");

    // The thesis: the second turn UPDATES, it does not REBUILD.
    expect(turn2Patches.patches.some((p) => p.op === "updateData" || p.op === "updateProps")).toBe(true);
    expect(turn2Patches.patches.some((p) => p.op === "removeComponent")).toBe(false);

    const afterTurn2 = applyBatch(afterTurn1.state, turn2Patches.patches, validator);
    if (!afterTurn2.ok) throw new Error(afterTurn2.error);

    // Still the SAME component, not a fresh one replacing it.
    expect(afterTurn2.state.components["pantry-table"]).toBeDefined();
    expect((afterTurn2.state.components["pantry-table"]!.props as { caption: string }).caption).toBe("Expiring this week");
    expect(afterTurn2.state.components.root!.children).toContain("pantry-table");
  });

  it("not_configured degrades visibly when no classifier key is set, never throws", async () => {
    const unconfigured = createDino<Intent>({
      intents,
      catalog: catalogMeta,
      models: {
        classifier: { provider: "typesafe", apiKey: "", model: "jev-1.13.0" },
        composer: { provider: "anthropic", apiKey: "", model: "claude-opus-5" },
      },
      tools: [searchPantryTool],
      principles,
    });
    const frames = await collectFrames(unconfigured.turn({ kind: "utterance", text: "do we have paprika", at: "2026-09-30T09:00:00Z" }, initialState(), []));
    const failure = frames.find((f) => f.kind === "failure");
    expect(failure && failure.kind === "failure" && failure.reason).toBe("not_configured");
  });
});

// ---------------------------------------------------------------------
// M2 — cold start; PLAN drilling (the load-bearing piece); the three-rung
// gate wired; the card restriction. Docs/06-runtime-design.md, "Done when".
// ---------------------------------------------------------------------

describe("M2: cold start", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("dino.coldStart() builds the RESTOCK surface (pantry-table + stock-tile) with ZERO transport calls", async () => {
    const spy = vi.fn(async () => {
      throw new Error("dino.coldStart() must never touch the network — it is deterministic, no model, no classifier call");
    });
    vi.stubGlobal("fetch", spy);

    const state = await dino.coldStart();

    expect(spy).not.toHaveBeenCalled();
    expect(state).not.toBeNull();
    if (!state) throw new Error("expected a cold-start state");
    expect(state.mode).toBe("RESTOCK");
    expect(state.components["pantry-table"]).toBeDefined();
    expect(state.components["pantry-table"]!.slot).toBe("main");
    expect(state.components["stock-tile"]).toBeDefined();
    expect(state.components["stock-tile"]!.slot).toBe("status");
  });
});

describe("M2: PLAN drilling from an expiring item — the load-bearing piece", () => {
  const planMealsAnswer = {
    mode: { choice: "PLAN", probabilities: { PLAN: 0.9, RESTOCK: 0.08, FIND: 0.02 }, confidence: 0.9 },
    rung: { choice: "card", probabilities: { card: 0.85, text: 0.1, takeover: 0.05 }, confidence: 0.85 },
    continuity: { choice: "extend", probabilities: { extend: 0.95, replace: 0.03, beside: 0.02 }, confidence: 0.95 },
    scope: { choice: "recipes", probabilities: { recipes: 0.9, pantry: 0.05, none: 0.05 }, confidence: 0.9 },
  };

  it('a plan_meals click has NO fastPath — it reaches the resolver, and PLAN/extend adds a RecipeList beside the untouched RESTOCK table', async () => {
    const before = restockState();

    // Proves the manipulation itself has no fastPath: dispatchManipulation
    // must return "resolve", never "fastPath".
    const dispatch = dispatchManipulation("pantry-table", "plan_meals", { componentId: "pantry-table", recordId: "cumin-1" }, before, catalogMeta, () => "2026-09-30T09:10:00Z");
    expect(dispatch.kind).toBe("resolve");
    if (dispatch.kind !== "resolve") throw new Error("expected plan_meals to reach the resolver");
    expect(dispatch.event.kind).toBe("manipulation");
    if (dispatch.event.kind === "manipulation") {
      expect(dispatch.event.description).toMatch(/plan meals using the cumin/i);
    }

    const classifierFetch = createFakeTypesafeFetch([planMealsAnswer]);
    const composerFetch = createFakeAnthropicFetch([
      anthropicToolUseResponse([{ id: "tu_1", name: "search_recipes", input: { ingredientNames: ["cumin"] } }]),
      anthropicToolUseResponse([
        {
          id: "tu_2",
          name: COMPOSE_TOOL_NAME,
          input: {
            patches: [
              {
                op: "addComponent",
                id: "recipe-list",
                component: {
                  id: "recipe-list",
                  type: "RecipeList",
                  props: { id: "recipe-list", caption: "Recipes using cumin", records: [{ id: "recipe-tomato-lentil-soup", primary: "Tomato Lentil Soup", secondary: "35 min" }] },
                  children: null,
                  slot: "aside",
                  provisional: null,
                },
                parent: "root",
                index: null,
              },
            ],
          },
        },
      ]),
    ]);

    const testDino = buildDino(classifierFetch, composerFetch);
    const frames = await collectFrames(testDino.turn(dispatch.event, before, ["RESTOCK"]));

    const resolveFrame = frames.find((f) => f.kind === "resolve");
    expect(resolveFrame && !isIntentFailure(resolveFrame.outcome) && resolveFrame.outcome.mode.choice).toBe("PLAN");
    expect(resolveFrame && !isIntentFailure(resolveFrame.outcome) && resolveFrame.outcome.continuity.choice).toBe("extend");

    const toolCallFrame = frames.find((f) => f.kind === "tool_call");
    expect(toolCallFrame && toolCallFrame.kind === "tool_call" && toolCallFrame.name).toBe("search_recipes");

    const patchesFrame = frames.find((f) => f.kind === "patches");
    expect(patchesFrame).toBeDefined();
    if (!patchesFrame || patchesFrame.kind !== "patches") throw new Error("expected a patches frame");

    // The thesis: no removeComponent anywhere in the batch.
    expect(patchesFrame.patches.some((p) => p.op === "removeComponent")).toBe(false);

    const validator = createCatalogValidator(catalogMeta, layout);
    const after = applyBatch(before, patchesFrame.patches, validator);
    expect(after.ok).toBe(true);
    if (!after.ok) throw new Error(after.error);

    // The RESTOCK table: same id, byte-identical props — untouched.
    expect(after.state.components["pantry-table"]).toEqual(before.components["pantry-table"]);
    // The new recipe list landed beside it, in the card-target region.
    expect(after.state.components["recipe-list"]).toBeDefined();
    expect(after.state.components["recipe-list"]!.slot).toBe("aside");
    expect(after.state.components.root!.children).toContain("pantry-table");
    expect(after.state.components.root!.children).toContain("recipe-list");
  });
});

describe("M2: the three-rung gate — confidence can only suppress", () => {
  it("rung confidence below offerMinConfidence stays on text (emit_prose), never emit_surface_patches — the canvas is unchanged", async () => {
    const lowConfidenceTakeover = {
      mode: { choice: "FIND", probabilities: { FIND: 0.9, PLAN: 0.05, RESTOCK: 0.05 }, confidence: 0.9 },
      rung: { choice: "takeover", probabilities: { takeover: 0.2, card: 0.3, text: 0.5 }, confidence: 0.2 },
      continuity: { choice: "extend", probabilities: { extend: 0.9, replace: 0.05, beside: 0.05 }, confidence: 0.9 },
      scope: { choice: "pantry", probabilities: { pantry: 0.9, none: 0.1 }, confidence: 0.9 },
    };
    const classifierFetch = createFakeTypesafeFetch([lowConfidenceTakeover]);
    const composerFetch = createFakeAnthropicFetch([
      anthropicToolUseResponse([
        {
          id: "tu_1",
          name: PROSE_TOOL_NAME,
          input: { blocks: [{ kind: "paragraph", inline: [{ text: "You have three jars of paprika.", strong: null, source: null }] }] },
        },
      ]),
    ]);
    const before = initialState();
    const testDino = buildDino(classifierFetch, composerFetch);
    const frames = await collectFrames(testDino.turn({ kind: "utterance", text: "do we have paprika", at: "2026-09-30T09:00:00Z" }, before, []));

    expect(frames.some((f) => f.kind === "patches")).toBe(false);
    expect(frames.some((f) => f.kind === "offer")).toBe(false);
    const proseFrame = frames.find((f) => f.kind === "prose");
    expect(proseFrame).toBeDefined();

    // Canvas unchanged: no patches frame ever existed to apply.
    expect(before).toEqual(initialState());
  });
});

describe("M2: the card restriction — structural, backstopped by a typed failure", () => {
  const cardAnswer = {
    mode: { choice: "PLAN", probabilities: { PLAN: 0.9 }, confidence: 0.9 },
    rung: { choice: "card", probabilities: { card: 0.85 }, confidence: 0.85 },
    continuity: { choice: "extend", probabilities: { extend: 0.9 }, confidence: 0.9 },
    scope: { choice: "recipes", probabilities: { recipes: 0.9 }, confidence: 0.9 },
  };

  it("removeComponent is not even expressible in the card tool's schema — a parse failure, canvas unchanged", async () => {
    const classifierFetch = createFakeTypesafeFetch([cardAnswer]);
    const composerFetch = createFakeAnthropicFetch([
      anthropicToolUseResponse([{ id: "tu_1", name: COMPOSE_TOOL_NAME, input: { patches: [{ op: "removeComponent", id: "pantry-table" }] } }]),
    ]);
    const before = restockState();
    const testDino = buildDino(classifierFetch, composerFetch);
    const frames = await collectFrames(testDino.turn({ kind: "utterance", text: "plan meals", at: "2026-09-30T09:00:00Z" }, before, []));

    expect(frames.some((f) => f.kind === "patches")).toBe(false);
    const failure = frames.find((f) => f.kind === "failure");
    expect(failure).toBeDefined();
    expect(before).toEqual(restockState());
  });

  it("an addComponent targeting a non-cardTarget slot is rejected as a typed rung_restricted failure, canvas unchanged", async () => {
    const classifierFetch = createFakeTypesafeFetch([cardAnswer]);
    const composerFetch = createFakeAnthropicFetch([
      anthropicToolUseResponse([
        {
          id: "tu_1",
          name: COMPOSE_TOOL_NAME,
          input: {
            patches: [
              {
                op: "addComponent",
                id: "sneaky",
                component: { id: "sneaky", type: "RecipeList", props: { id: "sneaky", caption: "x", records: [] }, children: null, slot: "main", provisional: null },
                parent: "root",
                index: null,
              },
            ],
          },
        },
      ]),
    ]);
    const before = restockState();
    const testDino = buildDino(classifierFetch, composerFetch);
    const frames = await collectFrames(testDino.turn({ kind: "utterance", text: "plan meals", at: "2026-09-30T09:00:00Z" }, before, []));

    expect(frames.some((f) => f.kind === "patches")).toBe(false);
    const failure = frames.find((f) => f.kind === "failure");
    expect(failure).toBeDefined();
    expect(failure && failure.kind === "failure" && failure.reason).toBe("rung_restricted");
    expect(before).toEqual(restockState());
  });
});

// ---------------------------------------------------------------------
// M3 — action tools, the approval gate, and the freeze. Docs/06-runtime-
// design.md's "Done when" (a)-(g); the invariant's static half lives in
// packages/core/src/server/composer/loop.invariant.test.ts.
// ---------------------------------------------------------------------

describe("M3: actions — an action tool_use never calls run; it proposes", () => {
  afterEach(() => {
    __resetPantryCacheForTests();
  });

  it("(a)+(d): yields a proposal frame AND a prose frame with proposals.length===1; the pantry JSON is byte-identical; ActionTool.run has zero calls", async () => {
    const originalRaw = readFileSync(PANTRY_DATA_PATH, "utf-8");
    const runSpy = vi.spyOn(adjustStockTool, "run");

    const classifierFetch = createFakeTypesafeFetch([textRungFindAnswer]);
    const composerFetch = createFakeAnthropicFetch([
      anthropicToolUseResponse([{ id: "tu_1", name: "adjust_stock", input: { itemId: "paprika-1", delta: -1 } }]),
      anthropicToolUseResponse([
        {
          id: "tu_2",
          name: PROSE_TOOL_NAME,
          input: { blocks: [{ kind: "paragraph", inline: [{ text: "Proposed using one jar of paprika.", strong: null, source: null }] }] },
        },
      ]),
    ]);

    const testDino = buildDinoWithActions(classifierFetch, composerFetch);
    const frames = await collectFrames(testDino.turn({ kind: "utterance", text: "use a jar of paprika", at: "2026-10-01T09:00:00Z" }, initialState(), []));

    const proposalFrame = frames.find((f) => f.kind === "proposal");
    expect(proposalFrame).toBeDefined();
    if (!proposalFrame || proposalFrame.kind !== "proposal") throw new Error("expected a proposal frame");
    expect(proposalFrame.proposal.actionName).toBe("adjust_stock");
    expect(proposalFrame.proposal.status).toBe("proposed");
    expect(proposalFrame.proposal.summary).toMatch(/Paprika/);

    const proseFrame = frames.find((f) => f.kind === "prose");
    expect(proseFrame).toBeDefined();
    if (!proseFrame || proseFrame.kind !== "prose") throw new Error("expected a prose frame");
    expect(proseFrame.proposals).toHaveLength(1);
    expect(proseFrame.proposals[0]!.id).toBe(proposalFrame.proposal.id);

    // No patches frame ever existed — nothing to apply, this was rung text.
    expect(frames.some((f) => f.kind === "patches")).toBe(false);

    expect(runSpy).not.toHaveBeenCalled();
    expect(readFileSync(PANTRY_DATA_PATH, "utf-8")).toBe(originalRaw);
    runSpy.mockRestore();
  });

  it("(b): dino.proposals.approve(id) calls ActionTool.run exactly once, the pantry JSON changes, and the outcome carries ActionResult.patches", async () => {
    const originalRaw = readFileSync(PANTRY_DATA_PATH, "utf-8");
    const classifierFetch = createFakeTypesafeFetch([textRungFindAnswer]);
    const composerFetch = createFakeAnthropicFetch([
      anthropicToolUseResponse([{ id: "tu_1", name: "adjust_stock", input: { itemId: "paprika-1", delta: -1 } }]),
      anthropicToolUseResponse([
        {
          id: "tu_2",
          name: PROSE_TOOL_NAME,
          input: { blocks: [{ kind: "paragraph", inline: [{ text: "Proposed using one jar of paprika.", strong: null, source: null }] }] },
        },
      ]),
    ]);
    const testDino = buildDinoWithActions(classifierFetch, composerFetch);
    const frames = await collectFrames(testDino.turn({ kind: "utterance", text: "use a jar of paprika", at: "2026-10-01T09:00:00Z" }, initialState(), []));
    const proposalFrame = frames.find((f) => f.kind === "proposal");
    if (!proposalFrame || proposalFrame.kind !== "proposal") throw new Error("expected a proposal frame");

    const runSpy = vi.spyOn(adjustStockTool, "run");
    try {
      const outcome = await testDino.proposals.approve(proposalFrame.proposal.id);
      expect(runSpy).toHaveBeenCalledTimes(1);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) throw new Error("expected approve to succeed");
      expect(outcome.proposal.status).toBe("executed");
      expect(outcome.result.patches?.length).toBeGreaterThan(0);

      const afterRaw = readFileSync(PANTRY_DATA_PATH, "utf-8");
      expect(afterRaw).not.toBe(originalRaw);
      const before = (JSON.parse(originalRaw) as Array<{ id: string; qty: number }>).find((i) => i.id === "paprika-1")!;
      const after = (JSON.parse(afterRaw) as Array<{ id: string; qty: number }>).find((i) => i.id === "paprika-1")!;
      expect(after.qty).toBe(before.qty - 1);

      // A second approve of the same id is a typed already_decided failure
      // — run is NOT called again (failures are values, never a retry).
      const second = await testDino.proposals.approve(proposalFrame.proposal.id);
      expect(second.ok).toBe(false);
      if (second.ok) throw new Error("expected the second approve to fail");
      expect(second.reason).toBe("already_decided");
      expect(runSpy).toHaveBeenCalledTimes(1);
    } finally {
      writeFileSync(PANTRY_DATA_PATH, originalRaw);
    }
  });

  it("(c): reject(id) records status=rejected and ActionTool.run is never called", async () => {
    const classifierFetch = createFakeTypesafeFetch([textRungFindAnswer]);
    const composerFetch = createFakeAnthropicFetch([
      anthropicToolUseResponse([{ id: "tu_1", name: "add_to_shopping_list", input: { itemName: "Paprika", qty: 2 } }]),
      anthropicToolUseResponse([
        {
          id: "tu_2",
          name: PROSE_TOOL_NAME,
          input: { blocks: [{ kind: "paragraph", inline: [{ text: "Proposed adding paprika to the list.", strong: null, source: null }] }] },
        },
      ]),
    ]);
    const testDino = buildDinoWithActions(classifierFetch, composerFetch);
    const frames = await collectFrames(testDino.turn({ kind: "utterance", text: "add paprika to the list", at: "2026-10-01T09:00:00Z" }, initialState(), []));
    const proposalFrame = frames.find((f) => f.kind === "proposal");
    if (!proposalFrame || proposalFrame.kind !== "proposal") throw new Error("expected a proposal frame");

    const runSpy = vi.spyOn(addToShoppingListTool, "run");
    const outcome = testDino.proposals.reject(proposalFrame.proposal.id);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) throw new Error("expected reject to succeed");
    // Recorded, not discarded — the proposal is still there, as signal.
    expect(outcome.proposal.status).toBe("rejected");
    expect(testDino.proposals.get(proposalFrame.proposal.id)?.status).toBe("rejected");
    expect(runSpy).not.toHaveBeenCalled();
    runSpy.mockRestore();
  });

  it("an unknown proposal id is a typed not_found failure — never a throw", async () => {
    const testDino = buildDinoWithActions(createFakeTypesafeFetch([]), createFakeAnthropicFetch([]));
    const outcome = await testDino.proposals.approve("does-not-exist");
    expect(outcome).toEqual({ ok: false, reason: "not_found", detail: expect.any(String) });
    const rejectOutcome = testDino.proposals.reject("does-not-exist");
    expect(rejectOutcome).toEqual({ ok: false, reason: "not_found", detail: expect.any(String) });
  });

  it("(f): every action tool's wire schema sent to Anthropic lacks eager_input_streaming", async () => {
    const classifierFetch = createFakeTypesafeFetch([textRungFindAnswer]);
    const { fetch: composerFetch, requests } = createRecordingFakeAnthropicFetch([
      anthropicToolUseResponse([{ id: "tu_1", name: "adjust_stock", input: { itemId: "paprika-1", delta: -1 } }]),
      anthropicToolUseResponse([
        { id: "tu_2", name: PROSE_TOOL_NAME, input: { blocks: [{ kind: "paragraph", inline: [{ text: "ok", strong: null, source: null }] }] } },
      ]),
    ]);
    const testDino = buildDinoWithActions(classifierFetch, composerFetch);
    await collectFrames(testDino.turn({ kind: "utterance", text: "use a jar of paprika", at: "2026-10-01T09:00:00Z" }, initialState(), []));

    expect(requests.length).toBeGreaterThan(0);
    const firstRequestTools = requests[0]!.tools as Array<Record<string, unknown>>;
    const actionToolDefs = firstRequestTools.filter((t) => t.name === "adjust_stock" || t.name === "add_to_shopping_list");
    expect(actionToolDefs.length).toBeGreaterThan(0);
    for (const def of actionToolDefs) {
      expect("eager_input_streaming" in def).toBe(false);
    }
  });
});

describe("M3: RecipeCard.cook — no fastPath, describe() -> resolver -> composer -> one proposal per ingredient", () => {
  function recipeCardState(): SurfaceState<Intent> {
    const ingredients: RecipeCardProps["ingredients"] = [
      { name: "Paprika", qty: 1, unit: "jars", itemId: "paprika-1", checked: false },
      { name: "Cumin", qty: 1, unit: "jars", itemId: "cumin-1", checked: false },
    ];
    return {
      id: "s-recipe",
      mode: "PLAN",
      root: "root",
      components: {
        root: { id: "root", type: "Root", props: {}, children: ["recipe-card-1"] },
        "recipe-card-1": {
          id: "recipe-card-1",
          type: "RecipeCard",
          props: { id: "recipe-card-1", recipeId: "recipe-paprika-chicken-stock-rice", title: "Paprika Rice with Chicken Stock", minutes: 40, ingredients },
          slot: "aside",
        },
      },
      data: {},
      provenance: {},
      revision: 0,
    };
  }

  const recipeCardCatalog = createCatalogMeta<Intent>([pantryTableMeta, answerMeta, stockTileMeta, recipeCardMeta]);

  it("cook has no fastPath — dispatchManipulation resolves, and the composer proposes one adjust_stock per ingredient", async () => {
    const before = recipeCardState();

    const dispatch = dispatchManipulation(
      "recipe-card-1",
      "cook",
      { componentId: "recipe-card-1", recipeId: "recipe-paprika-chicken-stock-rice" },
      before,
      recipeCardCatalog,
      () => "2026-10-01T09:10:00Z",
    );
    expect(dispatch.kind).toBe("resolve");
    if (dispatch.kind !== "resolve") throw new Error("expected cook to reach the resolver — it has no fastPath");
    expect(dispatch.event.kind).toBe("manipulation");
    if (dispatch.event.kind === "manipulation") {
      expect(dispatch.event.description).toMatch(/Cook Paprika Rice/);
      expect(dispatch.event.description).toMatch(/Paprika/);
      expect(dispatch.event.description).toMatch(/Cumin/);
    }

    const classifierFetch = createFakeTypesafeFetch([textRungCookAnswer]);
    const composerFetch = createFakeAnthropicFetch([
      anthropicToolUseResponse([
        { id: "tu_1", name: "adjust_stock", input: { itemId: "paprika-1", delta: -1 } },
        { id: "tu_2", name: "adjust_stock", input: { itemId: "cumin-1", delta: -1 } },
      ]),
      anthropicToolUseResponse([
        {
          id: "tu_3",
          name: PROSE_TOOL_NAME,
          input: { blocks: [{ kind: "paragraph", inline: [{ text: "Proposed using paprika and cumin to cook this.", strong: null, source: null }] }] },
        },
      ]),
    ]);

    const runSpy = vi.spyOn(adjustStockTool, "run");
    const testDino = buildDinoWithActions(classifierFetch, composerFetch);
    const frames = await collectFrames(testDino.turn(dispatch.event, before, ["RESTOCK"]));

    const resolveFrame = frames.find((f) => f.kind === "resolve");
    expect(resolveFrame && !isIntentFailure(resolveFrame.outcome) && resolveFrame.outcome.mode.choice).toBe("PLAN");

    const proposalFrames = frames.filter((f) => f.kind === "proposal");
    expect(proposalFrames).toHaveLength(2);

    const proseFrame = frames.find((f) => f.kind === "prose");
    expect(proseFrame).toBeDefined();
    if (!proseFrame || proseFrame.kind !== "prose") throw new Error("expected a prose frame");
    expect(proseFrame.proposals).toHaveLength(2);
    expect(proseFrame.proposals.every((p) => p.actionName === "adjust_stock")).toBe(true);

    // Proposing never executes — the RecipeCard's own flow is no exception.
    expect(runSpy).not.toHaveBeenCalled();
    runSpy.mockRestore();
  });
});

describe("M2: declared regions — fail at boot, not at first request", () => {
  it("a catalog entry whose slot names an undeclared region makes createDino throw at boot", () => {
    const brokenCatalog = createCatalogMeta<Intent>([{ ...pantryTableMeta, slot: "nonexistent-region" }, answerMeta, stockTileMeta]);
    expect(() =>
      createDino<Intent>({
        intents,
        catalog: brokenCatalog,
        models: {
          classifier: { provider: "typesafe", apiKey: "", model: "jev-1.13.0" },
          composer: { provider: "anthropic", apiKey: "", model: "claude-opus-5" },
        },
        tools: [searchPantryTool],
        principles,
      }),
    ).toThrow(/declares slot "nonexistent-region", which is not a declared region/);
  });
});
