import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ANTHROPIC_MODELS } from "@/contracts/provider";
import type { ComposeInput } from "@/contracts/provider";
import type { ComponentSpec, PatchValidator } from "@/contracts/component";
import type { IntentResult } from "@/contracts/intent";
import { createAnthropicComposer } from "./anthropicComposer";
import { ComposerProviderError } from "./errors";
import { COMPOSE_TOOL_NAME } from "./patchSchema";
import { PROSE_TOOL_NAME } from "./proseSchema";

function sseStream(frames: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
}

function sseFrame(type: string, body: Record<string, unknown>): string {
  return `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`;
}

/** A realistic tool-use stream: content_block_start for the tool, a handful
 *  of input_json_delta chunks that don't align with JSON boundaries, then
 *  content_block_stop. */
function toolUseStream(toolInputJson: string, opts: { toolName?: string } = {}): ReadableStream<Uint8Array> {
  const chunks: string[] = [];
  const piece = 7;
  for (let i = 0; i < toolInputJson.length; i += piece) {
    chunks.push(toolInputJson.slice(i, i + piece));
  }
  const frames = [
    sseFrame("message_start", { message: { id: "msg_1" } }),
    sseFrame("content_block_start", { index: 0, content_block: { type: "tool_use", id: "tu_1", name: opts.toolName ?? COMPOSE_TOOL_NAME } }),
    ...chunks.map((c) => sseFrame("content_block_delta", { index: 0, delta: { type: "input_json_delta", partial_json: c } })),
    sseFrame("content_block_stop", { index: 0 }),
    sseFrame("message_delta", { delta: { stop_reason: "tool_use" } }),
    sseFrame("message_stop", {}),
  ];
  return sseStream(frames);
}

const catalog: ComponentSpec[] = [
  {
    type: "MetricTile",
    tier: 1,
    description: "fixture metric tile",
    modes: ["MONITOR"],
    propsSchema: z.object({ id: z.string(), label: z.string(), value: z.union([z.number(), z.string()]) }),
    render: () => null,
  },
];

const passValidator: PatchValidator = { validateProps: () => ({ ok: true }) };

function fixtureIntent(overrides: Partial<IntentResult> = {}): IntentResult {
  return {
    mode: { choice: "MONITOR", probabilities: { MONITOR: 0.9 }, confidence: 0.9 },
    rung: { choice: "card", probabilities: { card: 0.8 }, confidence: 0.8 },
    continuity: { choice: "extend", probabilities: { extend: 0.9 }, confidence: 0.9 },
    scope: { choice: "linear", probabilities: { linear: 1 }, confidence: 1 },
    slots: {},
    latencyMs: 10,
    modelVersion: "jev-1.13.0",
    ...overrides,
  };
}

function textRungIntent(): IntentResult {
  return fixtureIntent({ rung: { choice: "text", probabilities: { text: 0.9 }, confidence: 0.9 } });
}

function fixtureInput(overrides: Partial<ComposeInput> = {}): ComposeInput {
  return {
    intent: fixtureIntent(),
    state: null,
    records: [],
    validator: passValidator,
    model: "claude-opus-5",
    ...overrides,
  };
}

async function drain<T>(iter: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const v of iter) out.push(v);
  return out;
}

describe("createAnthropicComposer", () => {
  it("streams a skeleton patch as soon as it's complete, then yields the final validated batch", async () => {
    const patch = { op: "setMode", mode: "MONITOR" };
    const toolJson = JSON.stringify({ patches: [patch] });
    const fetchImpl = vi.fn(async () => new Response(toolUseStream(toolJson), { status: 200 }));

    const composer = createAnthropicComposer({ apiKey: "sk-test", catalogFor: () => catalog, fetchImpl: fetchImpl as unknown as typeof fetch });
    const outcomes = await drain(composer.compose(fixtureInput()));

    expect(outcomes.length).toBeGreaterThanOrEqual(1);
    for (const outcome of outcomes) {
      expect(outcome).toEqual({ kind: "patches", patches: [patch] });
    }
  });

  it("rejects when the model never calls the tool (tool_choice is auto, so this must be handled, not assumed away)", async () => {
    const frames = [sseFrame("message_start", {}), sseFrame("content_block_start", { index: 0, content_block: { type: "text" } }), sseFrame("message_stop", {})];
    const fetchImpl = vi.fn(async () => new Response(sseStream(frames), { status: 200 }));
    const composer = createAnthropicComposer({ apiKey: "sk-test", catalogFor: () => catalog, fetchImpl: fetchImpl as unknown as typeof fetch });

    await expect(drain(composer.compose(fixtureInput()))).rejects.toThrow(ComposerProviderError);
  });

  it("rejects a non-2xx response without retrying into another provider", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 429, statusText: "Too Many Requests" }));
    const composer = createAnthropicComposer({ apiKey: "sk-test", catalogFor: () => catalog, fetchImpl: fetchImpl as unknown as typeof fetch });

    await expect(drain(composer.compose(fixtureInput()))).rejects.toThrow(ComposerProviderError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("throws on a schema-invalid final patch instead of yielding it", async () => {
    const badComponent = {
      op: "addComponent",
      id: "m1",
      component: { id: "m1", type: "MetricTile", props: { id: "m1" }, children: null, slot: null, provisional: null },
      parent: null,
      index: null,
    };
    const toolJson = JSON.stringify({ patches: [badComponent] });
    const fetchImpl = vi.fn(async () => new Response(toolUseStream(toolJson), { status: 200 }));
    const failingValidator: PatchValidator = { validateProps: () => ({ ok: false, error: "missing label" }) };

    const composer = createAnthropicComposer({ apiKey: "sk-test", catalogFor: () => catalog, fetchImpl: fetchImpl as unknown as typeof fetch });
    await expect(drain(composer.compose(fixtureInput({ validator: failingValidator })))).rejects.toThrow(/invalid props/);
  });

  it("yields synthesis_needed, and never calls the network, when the mode has no MONITOR catalog entries", async () => {
    const fetchImpl = vi.fn();
    const composer = createAnthropicComposer({ apiKey: "sk-test", catalogFor: () => [], fetchImpl: fetchImpl as unknown as typeof fetch });
    const outcomes = await drain(composer.compose(fixtureInput()));
    expect(outcomes).toEqual([{ kind: "synthesis_needed", need: expect.stringContaining("MONITOR"), bestMatch: null }]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses to build a request for a model id outside the Anthropic allowlist", async () => {
    const fetchImpl = vi.fn();
    const composer = createAnthropicComposer({ apiKey: "sk-test", catalogFor: () => catalog, fetchImpl: fetchImpl as unknown as typeof fetch });
    await expect(drain(composer.compose(fixtureInput({ model: "claude-made-up" })))).rejects.toThrow(ComposerProviderError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  describe.each(ANTHROPIC_MODELS)("request shape for $id", (model) => {
    it("never forces tool_choice, sets strict:true on the tool, and resolves thinking per-model", async () => {
      let capturedBody: Record<string, unknown> | null = null;
      const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
        capturedBody = JSON.parse(init.body as string) as Record<string, unknown>;
        const toolJson = JSON.stringify({ patches: [{ op: "setMode", mode: "MONITOR" }] });
        return new Response(toolUseStream(toolJson), { status: 200 });
      });

      const composer = createAnthropicComposer({ apiKey: "sk-test", catalogFor: () => catalog, fetchImpl: fetchImpl as unknown as typeof fetch });
      await drain(composer.compose(fixtureInput({ model: model.id })));

      expect(capturedBody).not.toBeNull();
      const body = capturedBody as unknown as Record<string, unknown>;

      // Never {type:"any"} or {type:"tool",...} — a 400 on claude-fable-5-1.
      expect(body.tool_choice).toEqual({ type: "auto" });

      const tools = body.tools as Array<Record<string, unknown>>;
      expect(tools).toHaveLength(1);
      expect(tools[0]!.strict).toBe(true);
      expect((tools[0]!.input_schema as Record<string, unknown>).additionalProperties).toBe(false);

      if (model.thinking === "adaptive") {
        expect(body.thinking).toEqual({ type: "adaptive" });
      } else if (model.thinking === "budget_tokens") {
        expect(body).toMatchObject({ thinking: { type: "enabled" } });
        expect((body.thinking as Record<string, unknown>).budget_tokens).toBeGreaterThan(0);
      } else {
        expect(body.thinking).toBeUndefined();
      }

      // No assistant prefill: exactly one message, from the user.
      const messages = body.messages as Array<Record<string, unknown>>;
      expect(messages).toHaveLength(1);
      expect(messages[0]!.role).toBe("user");

      // Depth lives inside output_config, not top-level.
      expect(body.output_config).toMatchObject({ effort: expect.any(String) });
      expect(body.effort).toBeUndefined();
    });
  });

  describe("rung one — prose", () => {
    function textRungIntent(): IntentResult {
      return { ...fixtureIntent(), rung: { choice: "text", probabilities: { text: 0.9 }, confidence: 0.9 } };
    }

    it("offers ONLY the prose tool, never the patch tool — structural, not a prompt suggestion", async () => {
      let capturedBody: Record<string, unknown> | null = null;
      const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
        capturedBody = JSON.parse(init.body as string) as Record<string, unknown>;
        const toolJson = JSON.stringify({ text: "Nothing is overdue right now.", sources: [] });
        return new Response(toolUseStream(toolJson, { toolName: PROSE_TOOL_NAME }), { status: 200 });
      });
      const composer = createAnthropicComposer({ apiKey: "sk-test", catalogFor: () => catalog, fetchImpl: fetchImpl as unknown as typeof fetch });
      await drain(composer.compose(fixtureInput({ intent: textRungIntent() })));

      const tools = (capturedBody as unknown as Record<string, unknown>).tools as Array<Record<string, unknown>>;
      expect(tools).toHaveLength(1);
      expect(tools[0]!.name).toBe(PROSE_TOOL_NAME);
    });

    it("never calls catalogFor or Tier 1 selection for a rung-one turn — no component gets placed either way", async () => {
      const catalogFor = vi.fn(() => catalog);
      const tierOneCaller = vi.fn();
      const toolJson = JSON.stringify({ text: "x", sources: [] });
      const fetchImpl = vi.fn(async () => new Response(toolUseStream(toolJson, { toolName: PROSE_TOOL_NAME }), { status: 200 }));

      const composer = createAnthropicComposer({
        apiKey: "sk-test",
        catalogFor,
        tierOne: { caller: tierOneCaller as never, model: "jev-1.13.0" },
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      await drain(composer.compose(fixtureInput({ intent: textRungIntent() })));

      expect(catalogFor).not.toHaveBeenCalled();
      expect(tierOneCaller).not.toHaveBeenCalled();
    });

    it("yields exactly one {kind:'prose'} outcome, with citations filtered against the real records", async () => {
      const records: ComposeInput["records"] = [
        { id: "r1", packId: "linear", kind: "issue", title: "Issue r1", updatedAt: "2026-09-01T00:00:00Z", fields: {}, source: { packId: "linear", recordId: "r1", label: "Issue r1" } },
      ];
      const toolJson = JSON.stringify({
        text: "r1 is stale.",
        sources: [
          { packId: "linear", recordId: "r1", label: "Issue r1", href: null },
          { packId: "linear", recordId: "fabricated", label: "Not real", href: null },
        ],
      });
      const fetchImpl = vi.fn(async () => new Response(toolUseStream(toolJson, { toolName: PROSE_TOOL_NAME }), { status: 200 }));
      const composer = createAnthropicComposer({ apiKey: "sk-test", catalogFor: () => catalog, fetchImpl: fetchImpl as unknown as typeof fetch });

      const outcomes = await drain(composer.compose(fixtureInput({ intent: textRungIntent(), records })));
      expect(outcomes).toEqual([{ kind: "prose", text: "r1 is stale.", sources: [{ packId: "linear", recordId: "r1", label: "Issue r1" }] }]);
    });

    it("rejects when the model calls the patch tool instead of the prose tool on a rung-one turn", async () => {
      const toolJson = JSON.stringify({ patches: [{ op: "setMode", mode: "MONITOR" }] });
      const fetchImpl = vi.fn(async () => new Response(toolUseStream(toolJson, { toolName: COMPOSE_TOOL_NAME }), { status: 200 }));
      const composer = createAnthropicComposer({ apiKey: "sk-test", catalogFor: () => catalog, fetchImpl: fetchImpl as unknown as typeof fetch });

      await expect(drain(composer.compose(fixtureInput({ intent: textRungIntent() })))).rejects.toThrow(ComposerProviderError);
    });

    it("rejects a malformed prose tool call rather than yielding a best-effort guess", async () => {
      const toolJson = JSON.stringify({ text: "" }); // missing `sources`, empty text
      const fetchImpl = vi.fn(async () => new Response(toolUseStream(toolJson, { toolName: PROSE_TOOL_NAME }), { status: 200 }));
      const composer = createAnthropicComposer({ apiKey: "sk-test", catalogFor: () => catalog, fetchImpl: fetchImpl as unknown as typeof fetch });

      await expect(drain(composer.compose(fixtureInput({ intent: textRungIntent() })))).rejects.toThrow(ComposerProviderError);
    });
  });
});
