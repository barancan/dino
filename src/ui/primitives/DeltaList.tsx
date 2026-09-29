"use client";

import { z } from "zod";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { formatDelta, formatRelativeTime } from "../lib/format";
import { statusSchema, StatusBadge } from "./shared/StatusBadge";

const deltaItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  detail: z.string().optional(),
  /** Positive = improved/grew, negative = declined. Direction is encoded by an
   *  arrow glyph AND the diverging color pair — never color alone. */
  delta: z.number(),
  /** Override the auto-formatted delta text, e.g. "+12%" instead of "+12". */
  deltaLabel: z.string().optional(),
  since: z.string(),
  status: statusSchema.optional(),
});
export type DeltaItem = z.infer<typeof deltaItemSchema>;

export const deltaListProps = z.object({
  id: z.string(),
  caption: z.string(),
  items: z.array(deltaItemSchema),
  expandedIds: z.array(z.string()).optional(),
  emptyState: z.object({ title: z.string(), description: z.string().optional() }).optional(),
  /** Reference time for relative timestamps — pinned for reproducible exports. */
  now: z.string().optional(),
});
export type DeltaListProps = z.infer<typeof deltaListProps>;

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
  type: "DeltaList",
  tier: 1,
  description:
    "A feed of recent changes, each with a signed delta (up/down, arrow + diverging " +
    "color + text — never color alone), a relative timestamp and an optional " +
    "disclosure detail. Use for MONITOR ('what moved since yesterday'). Choose over " +
    "RecordList when the point is the CHANGE itself (a delta, a direction, when it " +
    "happened) rather than the record's current attributes; choose over Timeline when " +
    "items are independent recent deltas rather than an ordered sequence of events on " +
    "one subject.",
  modes: ["MONITOR"],
  propsSchema: deltaListProps,
  manipulations: [
    {
      action: "expand",
      payloadSchema: z.object({ componentId: z.string(), expandedIds: z.array(z.string()) }),
      describe: (payload) => {
        const { expandedIds } = payload as { expandedIds: string[] };
        return expandedIds.length === 0 ? "Collapse all details" : `Expand ${expandedIds.length} item(s)`;
      },
      fastPath: (payload) => {
        const { componentId, expandedIds } = payload as { componentId: string; expandedIds: string[] };
        return [{ op: "updateProps", id: componentId, props: { expandedIds } }];
      },
    },
  ],
  render: (props, ctx) => <DeltaList {...deltaListProps.parse(props)} ctx={ctx} />,
};
