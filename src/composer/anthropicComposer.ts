import { ANTHROPIC_MODELS } from "@/contracts/provider";
import type { ComposeInput, ComposeOutcome, ComposerProvider } from "@/contracts/provider";
import type { ComponentMeta } from "@/ui/componentMeta";
import type { Mode, SourceRef, SurfacePatch } from "@/contracts/surface";
import type { SystemOneCaller } from "@/resolver";
import { COMPOSE_TOOL_NAME, composeToolJsonSchema } from "./patchSchema";
import { PROSE_TOOL_NAME, proseToolJsonSchema, toProseOutcome } from "./proseSchema";
import { PatchStreamScanner } from "./incrementalPatches";
import { buildProseSystemPrompt, buildSystemPrompt, buildUserContent } from "./prompt";
import { resolveThinking } from "./thinking";
import { selectTierOne } from "./tierOne";
import { parseSse } from "./sse";
import { ComposerProviderError } from "./errors";

export interface AnthropicComposerDeps {
  /** Never `process.env`, never a request body — the caller (the
   *  `/api/compose` route) reads it via `CredentialStore.readSecret`
   *  exactly like the resolver does (Docs/01-architecture.md, "The key
   *  never reaches the browser"). */
  apiKey: string;
  /** Injected rather than importing `@/ui` directly, so this package's own
   *  tests can supply small fixture catalogs without pulling in React or the
   *  real Tier 1 primitives. Production wiring passes `catalogMeta.forMode`
   *  (`@/ui/catalogMeta` — server-safe; see that module's doc comment for
   *  why `@/ui/catalog`'s real, `"use client"`-tainted catalog cannot be
   *  used from a Route Handler at all). Never consulted for a rung-one
   *  ("text") turn — no component gets placed either way. */
  catalogFor: (mode: Mode) => readonly ComponentMeta[];
  /** Optional — Tier 1 selection is an advisory hint (see `tierOne.ts`), not
   *  a hard dependency. Omit to skip it (e.g. Typesafe unconfigured; the
   *  composer still works, just without the retrieval-before-generation
   *  hint in its prompt). */
  tierOne?: { caller: SystemOneCaller; model: string };
  baseURL?: string;
  fetchImpl?: typeof fetch;
  maxTokens?: number;
}

const ANTHROPIC_VERSION = "2023-06-01"; // matches src/connections/providers/anthropic.ts
const DEFAULT_MAX_TOKENS = 4096;

function describeNeed(intent: ComposeInput["intent"]): string {
  const target = intent.slots.target;
  return [
    `mode=${intent.mode.choice}`,
    `rung=${intent.rung.choice}`,
    `continuity=${intent.continuity.choice}`,
    `scope=${intent.scope.choice}`,
    target ? `target=${target}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

function validateFinal(patches: readonly SurfacePatch[], input: ComposeInput): void {
  // Tracks types introduced earlier in THIS batch so a later `updateProps`
  // patch targeting a component the same batch just added can still be
  // checked, not just ones already on `input.state`.
  const typesInBatch = new Map<string, string>();
  if (input.state) {
    for (const c of Object.values(input.state.components)) typesInBatch.set(c.id, c.type);
  }
  for (const patch of patches) {
    if (patch.op === "addComponent") {
      const result = input.validator.validateProps(patch.component.type, patch.component.props);
      if (!result.ok) {
        throw new ComposerProviderError(
          `composer emitted invalid props for addComponent "${patch.id}" (${patch.component.type}): ${result.error}`,
          "invalid_response",
        );
      }
      typesInBatch.set(patch.component.id, patch.component.type);
    } else if (patch.op === "updateProps") {
      const type = typesInBatch.get(patch.id);
      // Unknown target (not in current state and not added earlier in this
      // batch) — not this function's job to reject; the surface engine
      // rejects an unknown ComponentId at apply time regardless (A's
      // contract obligation, `src/surface/README.md`). We only validate
      // what we CAN resolve a type for.
      if (!type) continue;
      const result = input.validator.validateProps(type, patch.props);
      if (!result.ok) {
        throw new ComposerProviderError(
          `composer emitted invalid props for updateProps "${patch.id}" (${type}): ${result.error}`,
          "invalid_response",
        );
      }
    }
  }
}

interface AnthropicSseTextDelta {
  type: "content_block_start" | "content_block_delta" | "content_block_stop" | string;
  index?: number;
  content_block?: { type: string; name?: string };
  delta?: { type: string; partial_json?: string; text?: string };
}

/**
 * Real, `fetch`-based Anthropic Messages API client — no `@ai-sdk/anthropic`
 * (not installed in this worktree; see the composer README for why building
 * against raw `fetch` was preferred here over stubbing this provider out).
 * Implements every allowlist-wide constraint Agent F requirement 3 names:
 * `tool_choice: "auto"` (never forced — a 400 on `claude-fable-5-1`),
 * `strict: true` at the top level of the tool definition, `thinking`
 * resolved per model (`thinking.ts`), streaming, and no assistant prefill
 * (we only ever send a single user message).
 *
 * Two tools exist (`patchSchema.ts`'s `emit_surface_patches`,
 * `proseSchema.ts`'s `emit_prose_answer`) and exactly one is ever offered
 * per request, chosen by `input.intent.rung.choice`: `"text"` gets ONLY the
 * prose tool, everything else gets ONLY the patch tool. That is a
 * structural guarantee, not a prompt suggestion — a rung-one turn cannot
 * come back with patches because the patch tool was never in the request.
 */
export function createAnthropicComposer(deps: AnthropicComposerDeps): ComposerProvider {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const baseURL = deps.baseURL ?? "https://api.anthropic.com";

  return {
    id: "anthropic",

    async *compose(input: ComposeInput): AsyncIterable<ComposeOutcome> {
      const modelOption = ANTHROPIC_MODELS.find((m) => m.id === input.model);
      if (!modelOption) {
        throw new ComposerProviderError(
          `"${input.model}" is not in the Anthropic allowlist (src/contracts/provider.ts) — refusing to construct a request for an id we didn't curate.`,
          "invalid_response",
        );
      }

      const isProseRung = input.intent.rung.choice === "text";
      const mode = input.intent.mode.choice;

      let catalog: readonly ComponentMeta[] = [];
      if (!isProseRung) {
        catalog = deps.catalogFor(mode);
        if (catalog.length === 0) {
          yield { kind: "synthesis_needed", need: `no Tier 1 catalog entries registered for mode ${mode}`, bestMatch: null };
          return;
        }
      }

      const tierOne =
        !isProseRung && deps.tierOne
          ? await selectTierOne(describeNeed(input.intent), catalog, deps.tierOne.caller, deps.tierOne.model)
          : null;

      const thinking = resolveThinking(modelOption);
      const toolName = isProseRung ? PROSE_TOOL_NAME : COMPOSE_TOOL_NAME;
      const body: Record<string, unknown> = {
        model: input.model,
        max_tokens: deps.maxTokens ?? DEFAULT_MAX_TOKENS,
        system: isProseRung ? buildProseSystemPrompt() : buildSystemPrompt(catalog),
        messages: [{ role: "user", content: buildUserContent(input, tierOne) }],
        tools: [
          isProseRung
            ? {
                name: PROSE_TOOL_NAME,
                description: "Emit this turn's rung-one prose answer — text plus its grounding sources. No canvas change.",
                input_schema: proseToolJsonSchema,
                strict: true,
              }
            : {
                name: COMPOSE_TOOL_NAME,
                description: "Emit the SurfacePatch[] batch that applies this turn's changes to the MONITOR surface.",
                input_schema: composeToolJsonSchema,
                // Top-level field on the TOOL, not on tool_choice (requirement 3, bullet 2).
                strict: true,
              },
        ],
        // Never forced — {type:"any"}/{type:"tool"} 400s on claude-fable-5-1.
        // The instruction to call it lives in the system prompt instead.
        tool_choice: { type: "auto" },
        ...(thinking ? { thinking } : {}),
        // Reasoning depth lives INSIDE output_config, not top-level
        // (requirement 3, bullet 5). No documented source pins "medium" as
        // correct for composition specifically — flagged, not verified.
        output_config: { effort: "medium" },
        stream: true,
      };

      let response: Response;
      try {
        response = await fetchImpl(`${baseURL}/v1/messages`, {
          method: "POST",
          headers: {
            "x-api-key": deps.apiKey,
            "anthropic-version": ANTHROPIC_VERSION,
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
        });
      } catch (err) {
        throw new ComposerProviderError(
          `could not reach the Anthropic API: ${err instanceof Error ? err.message : String(err)}`,
          "unreachable",
        );
      }

      if (!response.ok || !response.body) {
        const text = await response.text().catch(() => "");
        throw new ComposerProviderError(`Anthropic API returned ${response.status} ${response.statusText}. ${text}`.trim(), "http_error");
      }

      // Patches get the incremental skeleton scanner (best-effort progressive
      // yields — see PatchStreamScanner's doc comment); prose is just
      // accumulated as raw text and parsed once, since there is nothing
      // meaningful to render mid-stream from a partial JSON string (no
      // word-by-word streaming here — a real scope cut, see
      // Docs/composer-shell.md).
      const scanner = isProseRung ? null : new PatchStreamScanner();
      let proseBuffer = "";
      let toolBlockIndex: number | null = null;
      let sawToolUse = false;

      for await (const event of parseSse(response.body)) {
        if (event.data === "" || event.data === "[DONE]") continue;
        let payload: AnthropicSseTextDelta;
        try {
          payload = JSON.parse(event.data) as AnthropicSseTextDelta;
        } catch {
          continue;
        }

        if (payload.type === "content_block_start" && payload.content_block?.type === "tool_use") {
          if (payload.content_block.name === toolName) {
            toolBlockIndex = payload.index ?? null;
            sawToolUse = true;
          }
          continue;
        }

        if (
          payload.type === "content_block_delta" &&
          payload.delta?.type === "input_json_delta" &&
          typeof payload.delta.partial_json === "string" &&
          payload.index === toolBlockIndex
        ) {
          if (scanner) {
            // Best-effort skeleton — see this module's doc comment. Not
            // individually validated; the caller should treat these as a
            // progressive preview and apply only the final outcome below as
            // committed history.
            const partial = scanner.push(payload.delta.partial_json);
            if (partial.length > 0) {
              yield { kind: "patches", patches: partial };
            }
          } else {
            proseBuffer += payload.delta.partial_json;
          }
        }
      }

      if (!sawToolUse) {
        throw new ComposerProviderError(
          `the model responded without calling "${toolName}" — tool_choice is "auto" per the allowlist constraint, so this can happen; there is no fallback (ADR 0002/0005's discipline applies here too).`,
          "no_tool_call",
        );
      }

      if (isProseRung) {
        let outcome: { text: string; sources: SourceRef[] };
        try {
          outcome = toProseOutcome(JSON.parse(proseBuffer), input.records);
        } catch (err) {
          throw new ComposerProviderError(
            `the model's tool call did not match the prose schema: ${err instanceof Error ? err.message : String(err)}`,
            "invalid_response",
          );
        }
        yield { kind: "prose", text: outcome.text, sources: outcome.sources };
        return;
      }

      let finalPatches: SurfacePatch[];
      try {
        finalPatches = scanner!.finalize();
      } catch (err) {
        throw new ComposerProviderError(
          `the model's tool call did not match the patch schema: ${err instanceof Error ? err.message : String(err)}`,
          "invalid_response",
        );
      }
      validateFinal(finalPatches, input);
      yield { kind: "patches", patches: finalPatches };
    },
  };
}
