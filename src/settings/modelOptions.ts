import { ANTHROPIC_MODELS, OPENAI_MODELS } from "@/contracts";
import type { ModelOption as CatalogModelOption } from "@/contracts";
import type { ModelOption } from "@/ui/settings/ModelPicker";

/**
 * `ModelPicker` (agent C) wants a `relativeCost` bucket so the choice is
 * informed, but the shared `ModelOption` shape in `src/contracts/provider.ts`
 * (source of truth for ids, context windows and capabilities) carries no
 * pricing field — there is no pricing API anywhere in this codebase. The
 * buckets below are an editorial reading of each model's own `notes` field
 * there (cited per entry), not sourced data. Flagged in the agent report as a
 * judgment call for a human to revisit once real pricing is available.
 */
const RELATIVE_COST: Record<string, ModelOption["relativeCost"]> = {
  // "Cheapest composer option."
  "claude-haiku-4-5": "low",
  "claude-sonnet-5": "medium",
  // "Best balance of capability and cost" sits above Sonnet, below Fable's
  // explicit "highest cost" — bucketed with Fable for lack of a finer scale.
  "claude-opus-5": "high",
  // "Most capable, highest cost."
  "claude-fable-5-1": "high",
  // "Cheapest GPT-6 tier."
  "gpt-6-luna": "low",
  // Default, mid-tier by elimination between Luna and Astra.
  "gpt-6-sol": "medium",
  // "Most capable GPT-6 tier, for the hardest end-to-end work."
  "gpt-6-astra": "high",
};

function toModelOptions(models: readonly CatalogModelOption[]): ModelOption[] {
  return models.map((m) => ({
    id: m.id,
    label: m.label,
    contextWindow: m.contextWindow,
    relativeCost: RELATIVE_COST[m.id],
  }));
}

export const ANTHROPIC_MODEL_OPTIONS: readonly ModelOption[] = toModelOptions(ANTHROPIC_MODELS);
export const OPENAI_MODEL_OPTIONS: readonly ModelOption[] = toModelOptions(OPENAI_MODELS);

/** Notes are display-only extra context (e.g. "Default.", "Takes budget_tokens,
 *  not adaptive.") shown alongside the picker — sourced verbatim from the
 *  allowlist, not duplicated by hand. */
export function notesFor(models: readonly CatalogModelOption[], id: string): string | undefined {
  return models.find((m) => m.id === id)?.notes;
}
