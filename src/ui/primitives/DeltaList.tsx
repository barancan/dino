"use client";

import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { formatDelta, formatRelativeTime } from "../lib/format";
import { StatusBadge } from "./shared/StatusBadge";
import { deltaListMeta, deltaListProps, type DeltaListProps } from "./DeltaList.meta";

export { deltaListProps, deltaListMeta, type DeltaItem, type DeltaListProps } from "./DeltaList.meta";

export interface DeltaListComponentProps extends DeltaListProps {
  ctx?: RenderContext;
}

export function DeltaList({
  id,
  caption,
  items,
  expandedIds = [],
  emptyState,
  now,
  ctx = noopRenderContext(),
}: DeltaListComponentProps) {
  const expandedSet = new Set(expandedIds);
  const nowDate = now ? new Date(now) : new Date();

  const toggle = (itemId: string) => {
    const next = expandedSet.has(itemId) ? expandedIds.filter((i) => i !== itemId) : [...expandedIds, itemId];
    ctx.reportInteraction("selecting");
    ctx.emit("expand", { componentId: id, expandedIds: next });
  };

  if (items.length === 0) {
    return (
      <div role="status" className="rounded-card border border-dashed border-border p-6 text-center">
        <p className="font-semibold">{emptyState?.title ?? "No changes to report"}</p>
        {emptyState?.description && <p className="mt-1 text-sm text-content-secondary">{emptyState.description}</p>}
      </div>
    );
  }

  return (
    <ul aria-label={caption} className="divide-y divide-border-subtle">
      {items.map((item) => {
        const expanded = expandedSet.has(item.id);
        const positive = item.delta > 0;
        const flat = item.delta === 0;
        const detailId = `${id}-${item.id}-detail`;
        return (
          <li key={item.id} className="py-2">
            <div
              className="flex items-center justify-between gap-3"
              onMouseEnter={() => ctx.reportInteraction("hovering")}
              onMouseLeave={() => ctx.reportInteraction("idle")}
            >
              <button
                type="button"
                className="flex flex-1 items-center justify-between gap-3 text-left"
                aria-expanded={item.detail ? expanded : undefined}
                aria-controls={item.detail ? detailId : undefined}
                onClick={() => item.detail && toggle(item.id)}
              >
                <span>
                  <span className="font-medium">{item.label}</span>
                  <span className="ml-2 text-xs text-content-tertiary">{formatRelativeTime(item.since, nowDate)}</span>
                </span>
                <span className="flex items-center gap-2">
                  {item.status && (
                    <StatusBadge label={item.status[0]!.toUpperCase() + item.status.slice(1)} status={item.status} />
                  )}
                  <span
                    className={cx(
                      "inline-flex items-center gap-1 font-medium tabular-nums",
                      flat && "text-content-secondary",
                      !flat && (positive ? "text-viz-diverging-pos-500" : "text-viz-diverging-neg-500"),
                    )}
                  >
                    <span aria-hidden="true">{flat ? "→" : positive ? "↑" : "↓"}</span>
                    {item.deltaLabel ?? formatDelta(item.delta)}
                  </span>
                </span>
              </button>
            </div>
            {item.detail && (
              <div id={detailId} hidden={!expanded} className="mt-1 pl-1 text-sm text-content-secondary">
                {item.detail}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export const deltaListSpec: ComponentSpec = {
  ...deltaListMeta,
  render: (props, ctx) => <DeltaList {...deltaListProps.parse(props)} ctx={ctx} />,
};
