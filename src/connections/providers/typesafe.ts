import { z } from "zod";
import { TypeSafeClient } from "@typesafe-ai/sdk";
import type { ProviderSpec } from "@/contracts";
import { JEV_DEFAULT_MODEL } from "@/contracts";
import { errorMessage } from "../util";
import { thresholdConfigSchema } from "@/contracts";

/**
 * Jev's model is pinned, not user-selectable (ADR 0002: never `jev-latest`).
 *
 * Confidence thresholds do belong here, though. Agent I built the threshold
 * controls the spec asked for and then had nowhere to put them — the spec
 * specified a UI for something with no storage. Thresholds are resolver
 * configuration keyed to a pinned model version, so the Typesafe connection is
 * their natural home.
 *
 * Optional because they are meaningless until agent H's confidence-vs-accuracy
 * curve exists. Absent means "use DEFAULT_THRESHOLDS", which are placeholders
 * and labelled as such.
 */
export const typesafeSettingsSchema = z
  .object({ thresholds: thresholdConfigSchema.optional() })
  .strict();

/**
 * Jev is a classifier (`systemOne`), not a chat/generation model — `contextWindow`,
 * `thinking` and `forcedToolChoice` are inherited from the shared `ModelOption`
 * shape for UI uniformity but are not meaningful here and are not sourced from any
 * Typesafe documentation. The composer (Agent F) does not consume this entry; only
 * `id` and `label` are used by the settings UI. Flagged in the report rather than
 * presented as verified.
 */
export const TYPESAFE_MODELS = [
  {
    id: JEV_DEFAULT_MODEL,
    label: "Jev 1.13.0",
    /**
     * Real, from Docs/02-research.md section 2: 64k tokens per request, of which
     * 32k covers the state plus the longest single question.
     */
    contextWindow: 64_000,
    // thinking / forcedToolChoice are deliberately absent. Jev is a classifier —
    // it generates no text and takes no tools, so those fields do not apply.
    notes:
      "Classifier, not a generation model. 64k per request; 32k for state plus " +
      "the longest question. Pinned, not user-selectable.",
  },
] as const;

/** `models.list()` — a cheap authenticated call with no side effects. */
export const typesafeProvider: ProviderSpec = {
  id: "typesafe",
  label: "Typesafe",
  models: TYPESAFE_MODELS,
  defaultModel: JEV_DEFAULT_MODEL,
  settingsSchema: typesafeSettingsSchema,
  async test(secret) {
    try {
      const client = new TypeSafeClient({ apiKey: secret, timeout: 8000 });
      const models = await client.models.list();
      return { ok: true, detail: `Typesafe API reachable (${models.length} model(s) available).` };
    } catch (err) {
      return { ok: false, detail: `Could not reach the Typesafe API: ${errorMessage(err)}` };
    }
  },
};
