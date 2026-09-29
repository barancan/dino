"use client";

import type { ComponentSpec, RenderContext } from "@/contracts/component";
import type { SourceRef } from "@/contracts/surface";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { evidencePanelMeta, evidencePanelProps, type EvidencePanelProps } from "./EvidencePanel.meta";

export { evidencePanelProps, evidencePanelMeta, type Excerpt, type EvidencePanelProps } from "./EvidencePanel.meta";

export interface EvidencePanelComponentProps extends EvidencePanelProps {
  ctx?: RenderContext;
}

export function EvidencePanel({
  id,
  caption,
  excerpts,
  selectedIds = [],
  layout = "list",
  emptyState,
  ctx = noopRenderContext(),
}: EvidencePanelComponentProps) {
  const selectedSet = new Set(selectedIds);

  const toggle = (excerptId: string) => {
    const next = selectedSet.has(excerptId) ? selectedIds.filter((i) => i !== excerptId) : [...selectedIds, excerptId];
    ctx.reportInteraction("selecting");
    ctx.emit("select", { componentId: id, selectedIds: next });
  };

  const viewSource = (source: SourceRef) => {
    ctx.emit("viewSource", { sourceRef: source });
  };

  if (excerpts.length === 0) {
    return (
      <div role="status" className="rounded-card border border-dashed border-border p-6 text-center">
        <p className="font-semibold">{emptyState?.title ?? "No evidence found"}</p>
        {emptyState?.description && <p className="mt-1 text-sm text-content-secondary">{emptyState.description}</p>}
      </div>
    );
  }

  return (
    <ul
      aria-label={caption}
      className={cx(layout === "columns" ? "grid grid-cols-1 gap-3 sm:grid-cols-2" : "flex flex-col gap-3")}
    >
      {excerpts.map((excerpt) => {
        const selected = selectedSet.has(excerpt.id);
        const checkboxId = `${id}-${excerpt.id}-select`;
        return (
          <li
            key={excerpt.id}
            className={cx("rounded-card border p-3", selected ? "border-content-primary" : "border-border")}
            onMouseEnter={() => ctx.reportInteraction("hovering")}
            onMouseLeave={() => ctx.reportInteraction("idle")}
          >
            <div className="flex items-start gap-2">
              <input
                id={checkboxId}
                type="checkbox"
                className="mt-1"
                checked={selected}
                onChange={() => toggle(excerpt.id)}
              />
              <div className="flex-1">
                <label htmlFor={checkboxId} className="block text-sm text-content-primary">
                  “{excerpt.snippet}”
                </label>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    className="text-xs text-content-secondary underline hover:text-content-primary"
                    onClick={() => viewSource(excerpt.source)}
                  >
                    {excerpt.source.label}
                  </button>
                  {excerpt.relevance !== undefined && (
                    <span className="flex items-center gap-1 text-xs text-content-tertiary">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-10 overflow-hidden rounded-pill bg-surface-secondary"
                      >
                        <span
                          className="block h-full bg-content-tertiary"
                          style={{ width: `${Math.round(excerpt.relevance * 100)}%` }}
                        />
                      </span>
                      {Math.round(excerpt.relevance * 100)}% relevant
                    </span>
                  )}
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export const evidencePanelSpec: ComponentSpec = {
  ...evidencePanelMeta,
  render: (props, ctx) => <EvidencePanel {...evidencePanelProps.parse(props)} ctx={ctx} />,
};
