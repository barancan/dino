import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import type { CatalogMeta } from "../../catalog/catalogMeta";
import { createCatalogValidator } from "../../catalog/catalogMeta";
import type { IntentResult } from "../../contracts/intent";
import type { SurfacePatch, SurfaceState, Rung } from "../../contracts/surface";
import type { Layout } from "../../contracts/layout";
import type { ProseBlock } from "../../contracts/frame";
import type { ActionProposal, ActionTool, AnyTool } from "../../contracts/tool";
import { applyBatch } from "../../surface/reducer";
import { ANTHROPIC_MODELS, resolveThinking } from "../models";
import {
  COMPOSE_TOOL_NAME,
  composeToolInputSchemaFor,
  composeToolInputSchemaForCard,
  composeToolJsonSchemaFor,
  composeToolJsonSchemaForCard,
  toSurfacePatch,
  type PatchWire,
} from "./patchSchema";
import { PROSE_TOOL_NAME, proseToolInputSchema, proseToolJsonSchema, toProseBlocks } from "./proseSchema";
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
 *
 * M2: `rung` (the EFFECTIVE rung — `dino.ts`'s `turn()` already applied the
 * confidence gate before calling this) picks which ONE emit tool is
 * offered — `emit_prose` for `text`, `emit_surface_patches` for
 * `card`/`takeover` — restoring the structural two-tool split M1 collapsed
 * (`Docs/07-m1-boundary.md`). `card` additionally gets a STRUCTURALLY
 * narrower patch grammar (`composeToolJsonSchemaForCard`) with no
 * `removeComponent`/`moveComponent`/`setMode` variant to call at all.
 *
 * M3: `input.tools` may now include `ActionTool`s alongside `FetchTool`s —
 * both are offered to the model identically (name/description/input_schema,
 * `strict: true`, no `eager_input_streaming`). The one asymmetry is in how
 * their `tool_use` is handled below: a fetch tool's `run` is called inline,
 * same as always; an action tool's `tool_use` instead creates an
 * `ActionProposal` via `input.proposals.create(...)` and streams a
 * `"proposal"` frame — `ActionTool.run` is NEVER called from this file.
 * That is the whole structural argument the "tools inversion" rests on; see
 * `Docs/08-actions-and-freeze.md` for the full statement and
 * `loop.invariant.test.ts` for the static check that enforces it.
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
  | "invalid_response"
  /** M2: a `card`-rung batch targeted a non-`cardTarget` slot, or any
   *  rung's batch named a `slot` outside `principles.layout.regions` or a
   *  `type` outside that region's `allow` list. Checked post-hoc against
   *  the SAME `PatchValidator` the client uses, so the server catches it
   *  before ever streaming it down (`Docs/06-runtime-design.md`, "The
   *  three-rung gate, wired"). */
  | "rung_restricted";

/**
 * FROZEN (M3, 2026-10-01) — see `Docs/06-runtime-design.md` and
 * `Docs/08-actions-and-freeze.md`. A further change to this union's shape
 * needs an ADR (ADR 0008: "`DinoConfig`, `ComposeFrame` and `AnyTool`
 * freeze at M3, not before").
 */
export type ComposeFrame<I extends string = string> =
  | { kind: "tool_call"; name: string; input: unknown }
  | { kind: "tool_result"; name: string; recordCount: number }
  | { kind: "tool_error"; name: string; error: string }
  /** A progressive, best-effort preview — NEVER committed to history. Only
   *  the final `"patches"` frame is authoritative. */
  | { kind: "skeleton"; patches: SurfacePatch<I>[] }
  /** M3: one `ActionTool` `tool_use` became a proposal — streamed the
   *  instant it's created, in EVERY rung (a `text` turn may propose an
   *  action just as easily as a `card`/`takeover` one). Never a signal
   *  that anything executed — `ActionTool.run` is not called here. */
  | { kind: "proposal"; proposal: ActionProposal }
  /** Rung `text`: the canvas is untouched; `dino.ts`'s `turn()` forwards
   *  this straight through, never rewriting it into `"offer"`. `proposals`
   *  collects every `ActionProposal` created during THIS turn so a plain
   *  answer can carry approval chips — this is what the old `inline` rung
   *  was ever for (`Docs/decisions/0009-a-runtime-not-an-app.md`). */
  | { kind: "prose"; blocks: ProseBlock[]; proposals: ActionProposal[] }
  | { kind: "patches"; patches: SurfacePatch<I>[] }
  | { kind: "failure"; reason: ComposeFailureReason; detail: string };

export interface ComposeLoopInput<I extends string> {
  intent: IntentResult<I>;
  /** The EFFECTIVE rung, after `dino.ts`'s `turn()` already applied
   *  `gate()` — may be `"text"` even when `intent.rung.choice` was
   *  classified `"card"`/`"takeover"` (confidence can only suppress). */
  rung: Rung;
  state: SurfaceState<I> | null;
  catalog: CatalogMeta<I>;
  intentSchema: z.ZodType<I>;
  principles: { voice: string };
  layout: Layout;
  /** Already scope-narrowed by the caller (resolver scope classification
   *  narrows the tool list offered this turn, fetch AND action tools
   *  alike; a hesitant scope narrows nothing — see `dino.ts`'s `turn()`). */
  tools: readonly AnyTool[];
  /** M3: where an action `tool_use` becomes an `ActionProposal` — the ONLY
   *  thing this loop does with an action tool. `dino.ts` passes its
   *  `createProposalStore(config.tools)` here; tests can pass a narrower
   *  stub since the loop only ever calls `.create(...)`. */
  proposals: { create(tool: ActionTool, params: unknown, summary: string): ActionProposal };
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
}

function cardTargetRegionName(layout: Layout): string | undefined {
  return Object.entries(layout.regions).find(([, spec]) => spec.cardTarget)?.[0];
}

/**
 * Post-hoc, defense-in-depth check the model's emitted batch actually
 * structurally applies — general `slot`/`allow` region membership (ALL
 * rungs, via `PatchValidator.validateSlot`) plus, for `card`, that every
 * touched component sits in the declared `cardTarget` region. Never mutates
 * real state: `applyBatch` is run against the turn's own `state` purely to
 * get its verdict, and the result is discarded either way — `dino.ts`'s
 * caller (`DinoProvider`) does the REAL, persisted apply.
 */
function validateEmittedPatches<I extends string>(
  patches: readonly SurfacePatch<I>[],
  rung: Rung,
  state: SurfaceState<I> | null,
  catalog: CatalogMeta<I>,
  layout: Layout,
): { ok: true } | { ok: false; error: string } {
  if (rung === "card") {
    const cardTarget = cardTargetRegionName(layout);
    for (const patch of patches) {
      if (patch.op === "addComponent") {
        const slot = patch.component.slot ?? layout.default;
        if (!cardTarget || slot !== cardTarget) {
          return { ok: false, error: `card rung may only addComponent into the cardTarget region ("${cardTarget ?? "none declared"}"), got slot "${slot}"` };
        }
      }
      if (patch.op === "updateProps" && state) {
        const existing = state.components[patch.id];
        const slot = existing?.slot ?? layout.default;
        if (existing && (!cardTarget || slot !== cardTarget)) {
          return { ok: false, error: `card rung may only updateProps within the cardTarget region ("${cardTarget ?? "none declared"}"), component "${patch.id}" is in "${slot}"` };
        }
      }
    }
  }

  if (!state) return { ok: true }; // nothing to structurally validate against yet (first-ever turn).

  const validator = createCatalogValidator(catalog, layout);
  const result = applyBatch(state, patches, validator);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true };
}

/**
 * Runs the bounded tool loop for one turn. Yields progress frames and ends
 * with exactly one of `"prose"`/`"patches"` (success) or `"failure"` (a
 * typed, never-thrown failure — ADR 0002's discipline applied to the
 * composer).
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

  const isText = input.rung === "text";
  const isCard = input.rung === "card";
  const emitToolName = isText ? PROSE_TOOL_NAME : COMPOSE_TOOL_NAME;
  const emitTool: Anthropic.Tool = {
    name: emitToolName,
    description: isText
      ? "Emit the prose answer for this turn — blocks of heading/paragraph/list content, with per-span source citations."
      : "Emit the SurfacePatch[] batch that applies this turn's changes to the surface, as one atomic batch.",
    input_schema: (isText
      ? proseToolJsonSchema()
      : isCard
        ? composeToolJsonSchemaForCard()
        : composeToolJsonSchemaFor(input.intentSchema)) as Anthropic.Tool.InputSchema,
    strict: true,
    // On the patches emit tool only — lets the skeleton scanner see
    // `input_json_delta` chunks as they're generated instead of one
    // buffered burst at the end. Prose has no skeleton preview (nothing to
    // progressively render onto a canvas it isn't touching).
    ...(isText ? {} : { eager_input_streaming: true }),
  };
  // M3: fetch AND action tools are offered identically here — the
  // asymmetry is only in how their tool_use is handled below. Neither gets
  // `eager_input_streaming` (that's the emit tool's own preview mechanism
  // only), so an action tool's wire schema never carries it.
  const offeredToolDefs: Anthropic.Tool[] = input.tools.map((tool) => ({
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
    layout: input.layout,
    rung: input.rung,
  });

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: buildUserMessage({ intent: input.intent, state: input.state }) }];
  const thinking = resolveThinking(modelOption);

  let toolErrorCount = 0;
  // Every ActionProposal created during this turn, across every iteration —
  // attached to the final "prose" frame (rung text only) so a plain answer
  // can carry approval chips alongside the sentence that proposed them.
  const turnProposals: ActionProposal[] = [];
  const deadline = Date.now() + LIMITS.totalDeadlineMs;

  for (let iteration = 1; iteration <= LIMITS.maxIterations; iteration++) {
    if (Date.now() > deadline) {
      yield { kind: "failure", reason: "truncated", detail: "the turn exceeded its total time budget" };
      return;
    }

    // Termination is structural: on the last iteration only the emit tool
    // is offered, so the model CANNOT call anything else.
    const isLast = iteration === LIMITS.maxIterations;
    const toolsForRequest = isLast ? [emitTool] : [...offeredToolDefs, emitTool];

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

    const scanner = isText ? null : new PatchStreamScanner(input.intentSchema);
    let emitBlockIndex: number | null = null;

    try {
      for await (const event of stream) {
        if (event.type === "content_block_start" && event.content_block.type === "tool_use" && event.content_block.name === emitToolName) {
          emitBlockIndex = event.index;
        }
        if (scanner && event.type === "content_block_delta" && event.delta.type === "input_json_delta" && event.index === emitBlockIndex) {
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

    const emitBlock = toolUseBlocks.find((b) => b.name === emitToolName);
    if (emitBlock) {
      if (isText) {
        let blocks: ProseBlock[];
        try {
          const parsed = proseToolInputSchema.parse(emitBlock.input);
          blocks = toProseBlocks(parsed);
        } catch (err) {
          yield {
            kind: "failure",
            reason: "invalid_response",
            detail: `the model's tool call did not match the prose schema: ${err instanceof Error ? err.message : String(err)}`,
          };
          return;
        }
        yield { kind: "prose", blocks, proposals: turnProposals };
        return;
      }

      let patches: SurfacePatch<I>[];
      try {
        if (isCard) {
          const parsed = composeToolInputSchemaForCard().parse(emitBlock.input);
          patches = parsed.patches.map((p) => toSurfacePatch<I>(p as PatchWire<I>));
        } else {
          const parsed = composeToolInputSchemaFor(input.intentSchema).parse(emitBlock.input);
          patches = parsed.patches.map((p) => toSurfacePatch(p as never));
        }
      } catch (err) {
        yield {
          kind: "failure",
          reason: "invalid_response",
          detail: `the model's tool call did not match the patch schema: ${err instanceof Error ? err.message : String(err)}`,
        };
        return;
      }

      const validated = validateEmittedPatches(patches, input.rung, input.state, input.catalog, input.layout);
      if (!validated.ok) {
        yield { kind: "failure", reason: "rung_restricted", detail: validated.error };
        return;
      }

      yield { kind: "patches", patches };
      return;
    }

    if (toolUseBlocks.length === 0) {
      yield {
        kind: "failure",
        reason: "no_tool_call",
        detail: `the model responded without calling "${emitToolName}" — tool_choice is "auto", so this can happen; there is no fallback.`,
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

      if (tool.kind === "action") {
        // The tools inversion: an action `tool_use` becomes a proposal —
        // NEVER a call to `tool.run`. The only caller of `ActionTool.run`
        // in this whole package is `server/proposals.ts`'s `approve`,
        // reached only via `dino.proposals.approve(id)` /
        // `POST /proposals/:id/approve` (Docs/08-actions-and-freeze.md).
        const summary = tool.summarize(parsedInput.data);
        const proposal = input.proposals.create(tool, parsedInput.data, summary);
        turnProposals.push(proposal);
        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: `Proposed as ${proposal.id}: ${summary}. Awaiting user approval; do not assume it happened.`,
        });
        yield { kind: "proposal", proposal };
        continue;
      }

      // tool.kind === "fetch" here (AnyTool = FetchTool | ActionTool, and
      // the action branch above always `continue`s) — the ONLY `.run(` call
      // this file makes on a tool.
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
    detail: `exceeded ${LIMITS.maxIterations} iterations without the model calling "${emitToolName}"`,
  };
}
