"use client";

import { z } from "zod";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { sourceRefSchema, type SourceRef } from "@/contracts/surface";
import { noopRenderContext } from "../lib/renderContext";

const traceStepSchema = z.object({
  id: z.string(),
  /** What happened at this step, e.g. "Summed 14 issue estimates". */
  label: z.string(),
  source: sourceRefSchema,
});
export type SourceTraceStep = z.infer<typeof traceStepSchema>;

export const sourceTraceProps = z.object({
  id: z.string(),
  /** The rendered value this trace explains, e.g. "Cycle health: 82%". A value
   *  with no SourceRef chain is a bug, per ADR — this component IS that check,
   *  made visible. */
  valueLabel: z.string(),
  chain: z.array(traceStepSchema).min(1),
  expanded: z.boolean().optional(),
});
export type SourceTraceProps = z.infer<typeof sourceTraceProps>;

export interface SourceTraceComponentProps extends SourceTraceProps {
  ctx?: RenderContext;
}

export function SourceTrace({
  id,
  valueLabel,
  chain,
  expanded = false,
  ctx = noopRenderContext(),
}: SourceTraceComponentProps) {
  const listId = `${id}-chain`;

  const toggle = () => {
    ctx.emit("expand", { componentId: id, expanded: !expanded });
  };

  const viewSource = (source: SourceRef) => {
    ctx.reportInteraction("selecting");
    ctx.emit("viewSource", { sourceRef: source });
  };

  return (
    <div className="rounded-card-sm border border-border p-2 text-sm">
      <button type="button" className="flex w-full items-center justify-between gap-2" aria-expanded={expanded} aria-controls={listId} onClick={toggle}>
        <span className="font-medium">{valueLabel}</span>
        <span className="text-xs text-content-tertiary">
          {chain.length} source{chain.length === 1 ? "" : "s"} {expanded ? "−" : "+"}
        </span>
      </button>
      <ol id={listId} hidden={!expanded} className="mt-2 flex flex-col gap-1 border-l border-border pl-3">
        {chain.map((step) => (
          <li key={step.id} className="text-content-secondary">
            {step.label}{" "}
            <button type="button" className="underline hover:text-content-primary" onClick={() => viewSource(step.source)}>
              {step.source.label}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

export const sourceTraceSpec: ComponentSpec = {
  type: "SourceTrace",
  tier: 1,
  description:
    "The provenance chain for a SINGLE rendered value — every transform from raw " +
    "source to the number on screen, disclosed on demand. Use for INVESTIGATE " +
    "('where did this number come from') and SYNTHESIZE, wherever a claim needs to be " +
    "checkable. Choose over EvidencePanel when there is one value's derivation to " +
    "audit rather than several excerpts to weigh against each other.",
  modes: ["INVESTIGATE", "SYNTHESIZE"],
  propsSchema: sourceTraceProps,
  manipulations: [
    {
      action: "expand",
      payloadSchema: z.object({ componentId: z.string(), expanded: z.boolean() }),
      describe: (payload) => ((payload as { expanded: boolean }).expanded ? "Show the source chain" : "Hide the source chain"),
      fastPath: (payload) => {
        const { componentId, expanded } = payload as { componentId: string; expanded: boolean };
        return [{ op: "updateProps", id: componentId, props: { expanded } }];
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
  render: (props, ctx) => <SourceTrace {...sourceTraceProps.parse(props)} ctx={ctx} />,
};
