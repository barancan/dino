"use client";

import { useId } from "react";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { noopRenderContext } from "../lib/renderContext";
import { modelPickerMeta, modelPickerProps, type ModelOption, type ModelPickerCost, type ModelPickerProps } from "./ModelPicker.meta";

export { modelPickerProps, modelPickerMeta, type ModelOption, type ModelPickerCost, type ModelPickerProps } from "./ModelPicker.meta";

const COST_LABEL: Record<ModelPickerCost, string> = { low: "$", medium: "$$", high: "$$$" };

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
        {options.map((opt: ModelOption) => (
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
  ...modelPickerMeta,
  render: (props, ctx) => <ModelPicker {...modelPickerProps.parse(props)} ctx={ctx} />,
};
