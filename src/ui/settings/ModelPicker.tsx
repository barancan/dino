"use client";

import { useId } from "react";
import { z } from "zod";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { noopRenderContext } from "../lib/renderContext";

const costSchema = z.enum(["low", "medium", "high"]);
const COST_LABEL: Record<z.infer<typeof costSchema>, string> = { low: "$", medium: "$$", high: "$$$" };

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

export interface ModelPickerComponentProps extends ModelPickerProps {
  ctx?: RenderContext;
}

export function ModelPicker({
  id,
  label,
  options,
  selectedId,
  helpText,
  ctx = noopRenderContext(),
}: ModelPickerComponentProps) {
  const reactId = useId();
  const fieldId = `${id}-${reactId}`;
  const helpId = helpText ? `${fieldId}-help` : undefined;
  const selected = options.find((o) => o.id === selectedId);

  const select = (nextId: string) => {
    ctx.emit("select", { componentId: id, selectedId: nextId });
  };

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={fieldId} className="text-sm font-medium">
        {label}
      </label>
      {helpText && (
        <p id={helpId} className="text-xs text-content-secondary">
          {helpText}
        </p>
      )}
      <select
        id={fieldId}
        aria-describedby={helpId}
        value={selectedId}
        onChange={(e) => select(e.target.value)}
        onFocus={() => ctx.reportInteraction("manipulating")}
        onBlur={() => ctx.reportInteraction("idle")}
        className="rounded-card-sm border border-border p-1.5 text-sm"
      >
        {options.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.label}
            {opt.contextWindow ? ` — ${Math.round(opt.contextWindow / 1000)}K context` : ""}
            {opt.relativeCost ? ` · ${COST_LABEL[opt.relativeCost]} cost` : ""}
            {opt.isDefault ? " (default)" : ""}
          </option>
        ))}
      </select>
      {selected && (
        <p className="text-xs text-content-tertiary">
          {selected.contextWindow && <>Context window: {selected.contextWindow.toLocaleString()} tokens. </>}
          {selected.relativeCost && <>Relative cost: {COST_LABEL[selected.relativeCost]}.</>}
        </p>
      )}
    </div>
  );
}

export const modelPickerSpec: ComponentSpec = {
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
  render: (props, ctx) => <ModelPicker {...modelPickerProps.parse(props)} ctx={ctx} />,
};
