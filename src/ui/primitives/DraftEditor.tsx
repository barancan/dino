"use client";

import { useId } from "react";
import { z } from "zod";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { sourceRefSchema, type SourceRef } from "@/contracts/surface";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";

export const draftEditorProps = z.object({
  id: z.string(),
  /** Accessible label AND the model-facing description of what's being drafted. */
  label: z.string(),
  value: z.string(),
  placeholder: z.string().optional(),
  helpText: z.string().optional(),
  maxLength: z.number().int().positive().optional(),
  disabled: z.boolean().optional(),
  /** What kind of content this becomes — widens the surface without widening
   *  the editor's own affordances; a composer can target several channels
   *  with the same component. */
  target: z.enum(["comment", "status-update", "document"]).optional(),
  /** Excerpts pulled in from EvidencePanel/SourceTrace selections — shown as
   *  removable citation chips above the textarea. */
  citations: z.array(sourceRefSchema).optional(),
});
export type DraftEditorProps = z.infer<typeof draftEditorProps>;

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
  type: "DraftEditor",
  tier: 1,
  description:
    "A labelled text composer for a comment, status update or document, carrying " +
    "removable citation chips pulled from evidence and a submit affordance that " +
    "PROPOSES the content (never posts it directly — approval happens elsewhere). Use " +
    "for DRAFT, the only mode where the surface's job is producing new written " +
    "content rather than displaying existing data.",
  modes: ["DRAFT"],
  propsSchema: draftEditorProps,
  manipulations: [
    {
      action: "edit",
      payloadSchema: z.object({ componentId: z.string(), value: z.string() }),
      describe: () => "Edit the draft text",
      fastPath: (payload) => {
        const { componentId, value } = payload as { componentId: string; value: string };
        return [{ op: "updateProps", id: componentId, props: { value } }];
      },
    },
    {
      action: "removeCitation",
      payloadSchema: z.object({ componentId: z.string(), citations: z.array(sourceRefSchema) }),
      describe: (payload) => `Remove a cited source, ${(payload as { citations: SourceRef[] }).citations.length} remaining`,
      fastPath: (payload) => {
        const { componentId, citations } = payload as { componentId: string; citations: SourceRef[] };
        return [{ op: "updateProps", id: componentId, props: { citations } }];
      },
    },
    {
      action: "submit",
      payloadSchema: z.object({
        componentId: z.string(),
        value: z.string(),
        target: z.enum(["comment", "status-update", "document"]),
        citations: z.array(sourceRefSchema),
      }),
      describe: (payload) => {
        const { target } = payload as { target: string };
        return `Propose this draft as a ${target}`;
      },
      // No fastPath: proposing content is exactly the "manipulation is
      // prompting" case that must reach the resolver/action gate, never
      // apply itself directly.
    },
  ],
  render: (props, ctx) => <DraftEditor {...draftEditorProps.parse(props)} ctx={ctx} />,
};
