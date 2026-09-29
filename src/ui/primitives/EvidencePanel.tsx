"use client";

import { z } from "zod";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { sourceRefSchema, type SourceRef } from "@/contracts/surface";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";

const excerptSchema = z.object({
  id: z.string(),
  snippet: z.string(),
  source: sourceRefSchema,
  /** 0-1, rendered as a bar plus a percentage label — never color alone. */
  relevance: z.number().min(0).max(1).optional(),
});
export type Excerpt = z.infer<typeof excerptSchema>;

export const evidencePanelProps = z.object({
  id: z.string(),
  caption: z.string(),
  excerpts: z.array(excerptSchema),
  /** Excerpts the user has picked to carry into a draft or synthesis. */
  selectedIds: z.array(z.string()).optional(),
  layout: z.enum(["list", "columns"]).optional(),
  emptyState: z.object({ title: z.string(), description: z.string().optional() }).optional(),
});
export type EvidencePanelProps = z.infer<typeof evidencePanelProps>;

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
  type: "EvidencePanel",
  tier: 1,
  description:
    "Multiple source excerpts weighed side by side, each individually selectable to " +
    "carry into a draft, with a relevance meter and a link back to its source. Use for " +
    "INVESTIGATE ('what do we actually know about this') and SYNTHESIZE ('pull the " +
    "supporting quotes'). Choose over Prose when there are several distinct excerpts " +
    "to compare rather than one composed answer; choose over SourceTrace when the " +
    "excerpts themselves are the point rather than the provenance chain of a single " +
    "rendered value.",
  modes: ["INVESTIGATE", "SYNTHESIZE"],
  propsSchema: evidencePanelProps,
  manipulations: [
    {
      action: "select",
      payloadSchema: z.object({ componentId: z.string(), selectedIds: z.array(z.string()) }),
      describe: (payload) => {
        const { selectedIds } = payload as { selectedIds: string[] };
        return selectedIds.length === 0 ? "Clear selected evidence" : `Select ${selectedIds.length} excerpt(s)`;
      },
      fastPath: (payload) => {
        const { componentId, selectedIds } = payload as { componentId: string; selectedIds: string[] };
        return [{ op: "updateProps", id: componentId, props: { selectedIds } }];
      },
    },
    {
      action: "viewSource",
      payloadSchema: z.object({ sourceRef: sourceRefSchema }),
      describe: (payload) => `Show the source for “${(payload as { sourceRef: SourceRef }).sourceRef.label}”`,
      fastPath: (payload) => {
        const { sourceRef } = payload as { sourceRef: SourceRef };
        return [{ op: "updateData", path: "/ui/activeSourceId", value: sourceRef.recordId }];
      },
    },
  ],
  render: (props, ctx) => <EvidencePanel {...evidencePanelProps.parse(props)} ctx={ctx} />,
};
