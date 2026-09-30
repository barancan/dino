import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import type { CatalogMeta } from "../../catalog/catalogMeta";
import type { IntentResult } from "../../contracts/intent";
import type { SurfacePatch, SurfaceState } from "../../contracts/surface";
import type { AnyTool } from "../../contracts/tool";
import { ANTHROPIC_MODELS, resolveThinking } from "../models";
import { COMPOSE_TOOL_NAME, composeToolInputSchemaFor, composeToolJsonSchemaFor, toSurfacePatch } from "./patchSchema";
import { toStrictJsonSchema } from "./jsonSchema";
import { PatchStreamScanner } from "./incrementalPatches";
import { buildSystemPrompt, buildUserMessage } from "./prompt";

/**
 * The bounded tool loop over `@anthropic-ai/sdk`'s `messages.stream()` —
 * `ComposeInput.records` from `feature/poc-implementation`'s
 * `src/contracts/provider.ts` is replaced entirely: fetch tools run INSIDE
 * this loop instead of being pre-fetched by a caller
 * (`Docs/06-runtime-design.md`, "The tools inversion").
 *
 * A manual loop, not the SDK's beta tool runner: this milestone needs a
 * custom NDJSON transport (`ndjsonStream`) and per-delta `input_json_delta`
 * consumption for skeleton preview, which the tool runner does not expose.
 */
export const LIMITS = {
  maxIterations: 4,
  maxToolCallsPerIteration: 6,
  maxToolErrors: 2,
  maxTokens: 16_000,
  totalDeadlineMs: 20_000,
} as const;

export type ComposeFailureReason =
  | "not_configured"
  | "provider_unreachable"
  | "refused"
  | "truncated"
  | "no_tool_call"
  | "tool_budget_exhausted"
  | "invalid_response";

export type ComposeFrame<I extends string = string> =
  | { kind: "tool_call"; name: string; input: unknown }
  | { kind: "tool_result"; name: string; recordCount: number }
  | { kind: "tool_error"; name: string; error: string }
  /** A progressive, best-effort preview — NEVER committed to history. Only
   *  the final `"patches"` frame is authoritative. */
  | { kind: "skeleton"; patches: SurfacePatch<I>[] }
  | { kind: "patches"; patches: SurfacePatch<I>[] }
  | { kind: "failure"; reason: ComposeFailureReason; detail: string };

export interface ComposeLoopInput<I extends string> {
  intent: IntentResult<I>;
  state: SurfaceState<I> | null;
  catalog: CatalogMeta<I>;
  intentSchema: z.ZodType<I>;
  principles: { voice: string };
  regions: readonly string[];
  /** Already scope-narrowed by the caller (resolver scope classification
   *  narrows the fetch-tool list; a hesitant scope narrows nothing — see
   *  `dino.ts`'s `turn()`). */
  tools: readonly AnyTool[];
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
}

/**
 * Runs the bounded tool loop for one turn. Yields progress frames and ends
 * with exactly one of `"patches"` (success) or `"failure"` (a typed,
 * never-thrown failure — ADR 0002's discipline applied to the composer).
 */
export async function* composeLoop<I extends string>(input: ComposeLoopInput<I>): AsyncGenerator<ComposeFrame<I>> {
  if (!input.apiKey || input.apiKey.trim() === "") {
    yield { kind: "failure", reason: "not_configured", detail: "the composer has no apiKey configured (models.composer.apiKey)" };
    return;
  }

  const modelOption = ANTHROPIC_MODELS.find((m) => m.id === input.model);
  if (!modelOption) {
    yield {
      kind: "failure",
      reason: "invalid_response",
      detail: `"${input.model}" is not in the Anthropic allowlist (server/models.ts) — refusing to construct a request for an id we didn't curate.`,
    };
    return;
  }

  const client = new Anthropic({
    apiKey: input.apiKey,
    maxRetries: 0, // ADR 0002: a same-model retry quietly hides failure just as surely as a fallback.
    ...(input.fetchImpl ? { fetch: input.fetchImpl } : {}),
  });

  const emitTool: Anthropic.Tool = {
    name: COMPOSE_TOOL_NAME,
    description: "Emit the SurfacePatch[] batch that applies this turn's changes to the surface, as one atomic batch.",
    input_schema: composeToolJsonSchemaFor(input.intentSchema) as Anthropic.Tool.InputSchema,
    strict: true,
    // On the emit tool only (never the fetch tools) — lets the skeleton
    // scanner see `input_json_delta` chunks as they're generated instead
    // of one buffered burst at the end. The server no longer validates the
    // input under this flag, so the client must: `composeToolInputSchema`
    // below re-validates the accumulated input from `finalMessage()`
    // regardless of what the incremental scan saw.
    eager_input_streaming: true,
  };
  const fetchToolDefs: Anthropic.Tool[] = input.tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: toStrictJsonSchema(tool.input) as Anthropic.Tool.InputSchema,
    strict: true,
  }));

  const catalogForIntent = input.catalog.forIntent(input.intent.mode.choice);
  const system = buildSystemPrompt({
    catalog: catalogForIntent,
    principles: input.principles,
    intent: input.intent.mode.choice,
    tools: input.tools,
    regions: input.regions,
  });

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: buildUserMessage({ intent: input.intent, state: input.state }) }];
  const composeToolInputSchema = composeToolInputSchemaFor(input.intentSchema);
  const thinking = resolveThinking(modelOption);

  let toolErrorCount = 0;
  const deadline = Date.now() + LIMITS.totalDeadlineMs;

  for (let iteration = 1; iteration <= LIMITS.maxIterations; iteration++) {
    if (Date.now() > deadline) {
      yield { kind: "failure", reason: "truncated", detail: "the turn exceeded its total time budget" };
      return;
    }

    // Termination is structural: on the last iteration only the emit tool
    // is offered, so the model CANNOT call anything else.
    const isLast = iteration === LIMITS.maxIterations;
    const toolsForRequest = isLast ? [emitTool] : [...fetchToolDefs, emitTool];

    const stream = client.messages.stream({
      model: input.model,
      max_tokens: LIMITS.maxTokens,
      system,
      messages,
      tools: toolsForRequest,
      // Never forced — {type:"any"}/{type:"tool"} 400s on claude-fable-5-1.
      tool_choice: { type: "auto" },
      ...(thinking ? { thinking } : {}),
      // No documented source pins "medium" as correct for composition
      // specifically — a flagged, honest placeholder, same discipline as
      // the resolver's thresholds.
      output_config: { effort: "medium" },
    });

    const scanner = new PatchStreamScanner(input.intentSchema);
    let emitBlockIndex: number | null = null;

    try {
      for await (const event of stream) {
        if (event.type === "content_block_start" && event.content_block.type === "tool_use" && event.content_block.name === COMPOSE_TOOL_NAME) {
          emitBlockIndex = event.index;
        }
        if (event.type === "content_block_delta" && event.delta.type === "input_json_delta" && event.index === emitBlockIndex) {
          const partial = scanner.push(event.delta.partial_json);
          if (partial.length > 0) yield { kind: "skeleton", patches: partial };
        }
      }
    } catch (err) {
      yield { kind: "failure", reason: "provider_unreachable", detail: err instanceof Error ? err.message : String(err) };
      return;
    }

    let message: Anthropic.Message;
    try {
      message = await stream.finalMessage();
    } catch (err) {
      yield { kind: "failure", reason: "provider_unreachable", detail: err instanceof Error ? err.message : String(err) };
      return;
    }

    if (message.stop_reason === "refusal") {
      const detail = message.stop_details && "explanation" in message.stop_details && typeof message.stop_details.explanation === "string"
        ? message.stop_details.explanation
        : "the model declined to respond";
      yield { kind: "failure", reason: "refused", detail };
      return;
    }

    const toolUseBlocks = message.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");

    if (message.stop_reason === "max_tokens") {
      yield { kind: "failure", reason: "truncated", detail: "hit max_tokens before finishing this turn" };
      return;
    }

    const emitBlock = toolUseBlocks.find((b) => b.name === COMPOSE_TOOL_NAME);
    if (emitBlock) {
      let patches: SurfacePatch<I>[];
      try {
        const parsed = composeToolInputSchema.parse(emitBlock.input);
        patches = parsed.patches.map((p) => toSurfacePatch(p as never));
      } catch (err) {
        yield {
          kind: "failure",
          reason: "invalid_response",
          detail: `the model's tool call did not match the patch schema: ${err instanceof Error ? err.message : String(err)}`,
        };
        return;
      }
      yield { kind: "patches", patches };
      return;
    }

    if (toolUseBlocks.length === 0) {
      yield {
        kind: "failure",
        reason: "no_tool_call",
        detail: `the model responded without calling "${COMPOSE_TOOL_NAME}" — tool_choice is "auto", so this can happen; there is no fallback.`,
      };
      return;
    }

    // Fetch tool calls: run in the loop, results accumulate as
    // DataRecord[]; all parallel tool_use results go back in ONE user
    // message.
    messages.push({ role: "assistant", content: message.content });

    const capped = toolUseBlocks.slice(0, LIMITS.maxToolCallsPerIteration);
    const overflow = toolUseBlocks.slice(LIMITS.maxToolCallsPerIteration);
    const toolResults: Anthropic.ToolResultBlockParam[] = [];

    for (const block of capped) {
      yield { kind: "tool_call", name: block.name, input: block.input };
      const tool = input.tools.find((t) => t.name === block.name);
      if (!tool) {
        toolErrorCount++;
        const error = `unknown tool "${block.name}"`;
        toolResults.push({ type: "tool_result", tool_use_id: block.id, is_error: true, content: error });
        yield { kind: "tool_error", name: block.name, error };
        continue;
      }
      const parsedInput = tool.input.safeParse(block.input);
      if (!parsedInput.success) {
        toolErrorCount++;
        const error = `invalid input: ${parsedInput.error.message}`;
        toolResults.push({ type: "tool_result", tool_use_id: block.id, is_error: true, content: error });
        yield { kind: "tool_error", name: block.name, error };
        continue;
      }
      try {
        const result = await tool.run(parsedInput.data, {});
        toolResults.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(result.records) });
        yield { kind: "tool_result", name: block.name, recordCount: result.records.length };
      } catch (err) {
        toolErrorCount++;
        const error = err instanceof Error ? err.message : String(err);
        toolResults.push({ type: "tool_result", tool_use_id: block.id, is_error: true, content: error });
        yield { kind: "tool_error", name: block.name, error };
      }
    }
    for (const block of overflow) {
      toolResults.push({ type: "tool_result", tool_use_id: block.id, is_error: true, content: "tool call budget exceeded for this iteration" });
    }

    if (toolErrorCount > LIMITS.maxToolErrors) {
      yield {
        kind: "failure",
        reason: "tool_budget_exhausted",
        detail: `${toolErrorCount} tool errors exceeded the budget of ${LIMITS.maxToolErrors}`,
      };
      return;
    }

    messages.push({ role: "user", content: toolResults });
  }

  yield {
    kind: "failure",
    reason: "tool_budget_exhausted",
    detail: `exceeded ${LIMITS.maxIterations} iterations without the model calling "${COMPOSE_TOOL_NAME}"`,
  };
}
