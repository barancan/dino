import { describe, expect, it } from "vitest";
import { applyBatch, createCatalogValidator, isIntentFailure, type SurfaceState, type TurnFrame } from "@dino/core";
import { COMPOSE_TOOL_NAME, createDino } from "@dino/core/server";
import { intents, type Intent } from "./dino.intents";
import { catalogMeta, principles, searchPantryTool } from "./dino.config";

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
    tools: [searchPantryTool],
    principles,
  });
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
