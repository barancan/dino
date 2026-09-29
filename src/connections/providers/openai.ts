import { z } from "zod";
import type { ProviderSpec } from "@/contracts";
import { OPENAI_MODELS } from "@/contracts";
import { errorMessage, truncate } from "../util";

const modelIds = OPENAI_MODELS.map((m) => m.id) as [string, ...string[]];

export const OPENAI_DEFAULT_MODEL = "gpt-6-sol";

export const openaiSettingsSchema = z.object({
  model: z.enum(modelIds),
});

/** GET /v1/models — the standard cheap auth-check call for the OpenAI API. */
export const openaiProvider: ProviderSpec = {
  id: "openai",
  label: "OpenAI",
  models: OPENAI_MODELS,
  defaultModel: OPENAI_DEFAULT_MODEL,
  settingsSchema: openaiSettingsSchema,
  async test(secret) {
    try {
      const res = await fetch("https://api.openai.com/v1/models", {
        method: "GET",
        headers: { Authorization: `Bearer ${secret}` },
      });
      if (res.ok) return { ok: true, detail: "OpenAI API reachable." };
      const body = await res.text().catch(() => "");
      return {
        ok: false,
        detail: `OpenAI API returned ${res.status} ${res.statusText}. ${truncate(body)}`.trim(),
      };
    } catch (err) {
      return { ok: false, detail: `Could not reach the OpenAI API: ${errorMessage(err)}` };
    }
  },
};
