/**
 * The composer's Anthropic model allowlist. A user never types a model id —
 * `createDino` validates `config.models.composer.model` against this at
 * boot (eager validation, "The developer's first 30 lines").
 *
 * Deliberately narrow for M1: id + `thinking` shape only. `ModelOption` in
 * `feature/poc-implementation`'s `src/contracts/provider.ts` also carried
 * `label`/`contextWindow`/pricing/`forcedToolChoice` for a settings UI this
 * milestone doesn't have (no runtime credential store, ADR 0009) — dropped
 * rather than carried as dead weight; re-add when something actually reads
 * them.
 */
export interface ModelOption {
  /** Exact API model id. Never constructed, never date-suffixed. */
  readonly id: string;
  /**
   * ANTHROPIC MESSAGES API ONLY. Current models take `{ type: "adaptive" }`;
   * Haiku 4.5 still takes `budget_tokens` — resolved per model, never
   * hardcoded to one shape (claude-api hard constraint).
   *
   * Absent means this concept does not apply (e.g. the classifier, which
   * isn't an Anthropic model at all).
   */
  readonly thinking?: "adaptive" | "budget_tokens";
}

export const ANTHROPIC_MODELS: readonly ModelOption[] = [
  { id: "claude-opus-5", thinking: "adaptive" },
  { id: "claude-sonnet-5", thinking: "adaptive" },
  { id: "claude-haiku-4-5", thinking: "budget_tokens" },
] as const;

/**
 * Resolves `thinking` per model rather than hardcoding one shape. A
 * conservative, clearly-flagged `budget_tokens` placeholder (4096) for
 * models that still take it — composer output is patches, not prose, so it
 * doesn't need a large thinking budget; re-derive once real usage data
 * exists.
 */
export function resolveThinking(
  model: ModelOption,
): { type: "adaptive" } | { type: "enabled"; budget_tokens: number } | undefined {
  if (model.thinking === "adaptive") return { type: "adaptive" };
  if (model.thinking === "budget_tokens") return { type: "enabled", budget_tokens: 4096 };
  return undefined;
}
