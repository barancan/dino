import { z } from "zod";
import type { ProviderSpec } from "@/contracts";
import { ANTHROPIC_MODELS, ANTHROPIC_DEFAULT_MODEL } from "@/contracts";
import { errorMessage, truncate } from "../util";

const modelIds = ANTHROPIC_MODELS.map((m) => m.id) as [string, ...string[]];

export const anthropicSettingsSchema = z.object({
  model: z.enum(modelIds),
});

/** GET /v1/models — cheap, no tokens spent, proves the key is valid. See
 *  https://platform.claude.com/docs/en/api/models/list. */
export const anthropicProvider: ProviderSpec = {
  id: "anthropic",
  label: "Anthropic",
  models: ANTHROPIC_MODELS,
  defaultModel: ANTHROPIC_DEFAULT_MODEL,
  settingsSchema: anthropicSettingsSchema,
  async test(secret) {
    try {
      const res = await fetch("https://api.anthropic.com/v1/models?limit=1", {
        method: "GET",
        headers: {
          "x-api-key": secret,
          "anthropic-version": "2023-06-01",
        },
      });
      if (res.ok) return { ok: true, detail: "Anthropic API reachable." };
      const body = await res.text().catch(() => "");
      return {
        ok: false,
        detail: `Anthropic API returned ${res.status} ${res.statusText}. ${truncate(body)}`.trim(),
      };
    } catch (err) {
      return { ok: false, detail: `Could not reach the Anthropic API: ${errorMessage(err)}` };
    }
  },
};
