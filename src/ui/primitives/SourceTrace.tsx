"use client";

import type { ComponentSpec, RenderContext } from "@/contracts/component";
import type { SourceRef } from "@/contracts/surface";
import { noopRenderContext } from "../lib/renderContext";
import { sourceTraceMeta, sourceTraceProps, type SourceTraceProps } from "./SourceTrace.meta";

export { sourceTraceProps, sourceTraceMeta, type SourceTraceStep, type SourceTraceProps } from "./SourceTrace.meta";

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
  ...sourceTraceMeta,
  render: (props, ctx) => <SourceTrace {...sourceTraceProps.parse(props)} ctx={ctx} />,
};
