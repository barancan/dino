"use client";

import { useId, useState } from "react";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { noopRenderContext } from "../lib/renderContext";
import { secretFieldMeta, secretFieldProps, type SecretFieldProps } from "./SecretField.meta";

export { secretFieldProps, secretFieldMeta, type SecretFieldProps } from "./SecretField.meta";

export interface SecretFieldComponentProps extends SecretFieldProps {
  ctx?: RenderContext;
}

export function SecretField({
  id,
  label,
  configured,
  maskedHint,
  helpText,
  replacing = false,
  error,
  ctx = noopRenderContext(),
}: SecretFieldComponentProps) {
  const reactId = useId();
  const fieldId = `${id}-${reactId}`;
  // Local-only. Never lifted into props, never sent anywhere but `emit`.
  const [draft, setDraft] = useState("");

  const setReplacing = (next: boolean) => {
    ctx.emit("toggleReplace", { componentId: id, replacing: next });
  };

  const submit = () => {
    if (draft.length === 0) return;
    ctx.emit("replace", { componentId: id, value: draft });
    setDraft(""); // cleared the instant it's sent — never held longer than the submit.
    ctx.reportInteraction("idle");
  };

  const showForm = replacing || !configured;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={fieldId} className="text-sm font-medium">
        {label}
      </label>
      {helpText && <p className="text-xs text-content-secondary">{helpText}</p>}
      {!showForm && (
        <div className="flex items-center gap-2">
          <span className="rounded-card-sm border border-border bg-surface-secondary px-2 py-1 font-mono text-sm tabular-nums">
            {maskedHint ?? "••••"}
          </span>
          <button
            type="button"
            className="text-sm underline hover:text-content-secondary"
            onClick={() => setReplacing(true)}
          >
            Replace
          </button>
        </div>
      )}
      {showForm && (
        <div className="flex items-center gap-2">
          <input
            id={fieldId}
            type="password"
            autoComplete="off"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={() => ctx.reportInteraction("manipulating")}
            className="rounded-card-sm border border-border p-1.5 text-sm"
          />
          <button
            type="button"
            className="dino-press rounded-pill bg-content-primary px-3 py-1 text-sm font-medium text-background disabled:opacity-40"
            disabled={draft.length === 0}
            onClick={submit}
          >
            Save
          </button>
          {configured && (
            <button
              type="button"
              className="text-sm text-content-secondary underline"
              onClick={() => {
                setDraft("");
                setReplacing(false);
              }}
            >
              Cancel
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-viz-status-critical">
          {error}
        </p>
      )}
    </div>
  );
}

export const secretFieldSpec: ComponentSpec = {
  ...secretFieldMeta,
  render: (props, ctx) => <SecretField {...secretFieldProps.parse(props)} ctx={ctx} />,
};
