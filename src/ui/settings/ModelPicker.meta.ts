import { z } from "zod";
import type { ComponentMeta } from "../componentMeta";

const costSchema = z.enum(["low", "medium", "high"]);
export type ModelPickerCost = z.infer<typeof costSchema>;

const modelOptionSchema = z.object({
  /** The exact allowlisted id string (provider.ts) — never typed by hand. */
  id: z.string(),
  label: z.string(),
  contextWindow: z.number().int().positive().optional(),
  relativeCost: costSchema.optional(),
  isDefault: z.boolean().optional(),
});
export type ModelOption = z.infer<typeof modelOptionSchema>;

export const modelPickerProps = z.object({
  id: z.string(),
  label: z.string(),
  options: z.array(modelOptionSchema).min(1),
  selectedId: z.string(),
  helpText: z.string().optional(),
});
export type ModelPickerProps = z.infer<typeof modelPickerProps>;

export const modelPickerMeta: ComponentMeta = {
  type: "ModelPicker",
  tier: 1,
  description:
    "A select over a provider's server-curated model allowlist — the user never types " +
    "a model id, so a wrong id can never reach a request. Each option shows context " +
    "window and relative cost so the choice is informed. Settings-page only, one per " +
    "provider (or per feature that needs its own model, like the Typesafe resolver's " +
    "pinned version).",
  modes: ["LOCATE", "MONITOR", "INVESTIGATE", "COMPARE", "SYNTHESIZE", "DRAFT"],
  propsSchema: modelPickerProps,
  manipulations: [
    {
      action: "select",
      payloadSchema: z.object({ componentId: z.string(), selectedId: z.string() }),
      describe: (payload) => `Use model ${(payload as { selectedId: string }).selectedId}`,
      fastPath: (payload) => {
        const { componentId, selectedId } = payload as { componentId: string; selectedId: string };
        return [{ op: "updateProps", id: componentId, props: { selectedId } }];
      },
    },
  ],
};
