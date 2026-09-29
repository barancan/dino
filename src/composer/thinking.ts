import type { ModelOption } from "@/contracts/provider";

/**
 * Resolves `thinking` per model rather than hardcoding one shape (Agent F
 * requirement 3, bullet 4): current models take `{ type: "adaptive" }`;
 * `claude-haiku-4-5` still takes `budget_tokens`. `ModelOption.thinking` is
 * Anthropic-shaped and optional — absence means the concept does not apply
 * (a classifier, or a provider with no thinking config at all), and this
 * function returns `undefined` in exactly that case so the caller omits the
 * `thinking` key entirely rather than sending an empty/invented shape.
 *
 * The `budget_tokens` value itself isn't specified anywhere in this repo's
 * docs beyond "still takes budget_tokens" — 4096 here is a conservative,
 * clearly-flagged placeholder (composer output is patches, not prose; it
 * doesn't need a large thinking budget), not a verified default. Re-derive
 * once real usage data exists.
 */
export function resolveThinking(model: ModelOption): { type: "adaptive" } | { type: "enabled"; budget_tokens: number } | undefined {
  if (model.thinking === "adaptive") return { type: "adaptive" };
  if (model.thinking === "budget_tokens") return { type: "enabled", budget_tokens: 4096 };
  return undefined;
}
