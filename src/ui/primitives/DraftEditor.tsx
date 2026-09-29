"use client";

import { useId } from "react";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import type { SourceRef } from "@/contracts/surface";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { draftEditorMeta, draftEditorProps, type DraftEditorProps } from "./DraftEditor.meta";

export { draftEditorProps, draftEditorMeta, type DraftEditorProps } from "./DraftEditor.meta";

export interface DraftEditorComponentProps extends DraftEditorProps {
  ctx?: RenderContext;
}

export function DraftEditor({
  id,
  label,
  value,
  placeholder,
  helpText,
  maxLength,
  disabled = false,
  target = "comment",
  citations = [],
  ctx = noopRenderContext(),
}: DraftEditorComponentProps) {
  const reactId = useId();
  const fieldId = `${id}-${reactId}-field`;
  const helpId = helpText ? `${id}-${reactId}-help` : undefined;

  const edit = (nextValue: string) => {
    ctx.reportInteraction("manipulating");
    ctx.emit("edit", { componentId: id, value: nextValue });
  };

  const removeCitation = (recordId: string) => {
    const next = citations.filter((c) => c.recordId !== recordId);
    ctx.emit("removeCitation", { componentId: id, citations: next });
  };

  const submit = () => {
    ctx.reportInteraction("idle");
    ctx.emit("submit", { componentId: id, value, target, citations });
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={fieldId} className="text-sm font-medium">
        {label}
      </label>
      {citations.length > 0 && (
        <ul className="flex flex-wrap gap-1" aria-label="Cited sources">
          {citations.map((c: SourceRef) => (
            <li key={c.recordId} className="flex items-center gap-1 rounded-pill border border-border px-2 py-0.5 text-xs">
              {c.label}
              <button type="button" aria-label={`Remove citation ${c.label}`} onClick={() => removeCitation(c.recordId)}>
                {"×"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <textarea
        id={fieldId}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        disabled={disabled}
        aria-describedby={helpId}
        rows={4}
        className="rounded-card-sm border border-border p-2 text-sm focus:outline focus:outline-2 focus:outline-content-primary"
        onFocus={() => ctx.reportInteraction("manipulating")}
        onBlur={() => ctx.reportInteraction("idle")}
        onChange={(e) => edit(e.target.value)}
      />
      <div className="flex items-center justify-between gap-2">
        {helpText && (
          <p id={helpId} className="text-xs text-content-tertiary">
            {helpText}
          </p>
        )}
        {maxLength && (
          <p className={cx("ml-auto text-xs tabular-nums", value.length > maxLength * 0.9 ? "text-viz-status-warning" : "text-content-tertiary")}>
            {value.length}/{maxLength}
          </p>
        )}
      </div>
      <button
        type="button"
        disabled={disabled || value.trim().length === 0}
        onClick={submit}
        className="dino-press self-start rounded-pill bg-content-primary px-4 py-1.5 text-sm font-medium text-background disabled:opacity-40"
      >
        Propose {target === "comment" ? "comment" : target === "status-update" ? "update" : "document"}
      </button>
    </div>
  );
}

export const draftEditorSpec: ComponentSpec = {
  ...draftEditorMeta,
  render: (props, ctx) => <DraftEditor {...draftEditorProps.parse(props)} ctx={ctx} />,
};
