"use client";

import { z } from "zod";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { sourceRefSchema, type SourceRef } from "@/contracts/surface";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { formatRelativeTime } from "../lib/format";
import { statusSchema, StatusBadge } from "./shared/StatusBadge";

const timelineEventSchema = z.object({
  id: z.string(),
  at: z.string(),
  title: z.string(),
  detail: z.string().optional(),
  actor: z.string().optional(),
  status: statusSchema.optional(),
  sources: z.array(sourceRefSchema).optional(),
});
export type TimelineEvent = z.infer<typeof timelineEventSchema>;

export const timelineProps = z.object({
  id: z.string(),
  caption: z.string(),
  events: z.array(timelineEventSchema),
  /** The subject the timeline is about, shown as a heading above the list. */
  subject: z.string().optional(),
  selectedEventId: z.string().optional(),
  expandedIds: z.array(z.string()).optional(),
  density: z.enum(["compact", "comfortable"]).optional(),
  emptyState: z.object({ title: z.string(), description: z.string().optional() }).optional(),
  now: z.string().optional(),
});
export type TimelineProps = z.infer<typeof timelineProps>;

export interface TimelineComponentProps extends TimelineProps {
  ctx?: RenderContext;
}

export function Timeline({
  id,
  caption,
  events,
  subject,
  selectedEventId,
  expandedIds = [],
  density = "comfortable",
  emptyState,
  now,
  ctx = noopRenderContext(),
}: TimelineComponentProps) {
  const expandedSet = new Set(expandedIds);
  const nowDate = now ? new Date(now) : new Date();
  const gap = density === "compact" ? "gap-2" : "gap-4";

  const select = (eventId: string) => {
    ctx.reportInteraction("selecting");
    ctx.emit("selectEvent", { componentId: id, eventId });
  };

  const toggle = (eventId: string) => {
    const next = expandedSet.has(eventId) ? expandedIds.filter((i) => i !== eventId) : [...expandedIds, eventId];
    ctx.emit("expand", { componentId: id, expandedIds: next });
  };

  if (events.length === 0) {
    return (
      <div role="status" className="rounded-card border border-dashed border-border p-6 text-center">
        <p className="font-semibold">{emptyState?.title ?? "No events yet"}</p>
        {emptyState?.description && <p className="mt-1 text-sm text-content-secondary">{emptyState.description}</p>}
      </div>
    );
  }

  return (
    <div>
      {subject && <h3 className="mb-2 font-semibold tracking-[-0.025em]">{subject}</h3>}
      <ol aria-label={caption} className={cx("relative flex flex-col border-l border-border pl-4", gap)}>
        {events.map((event) => {
          const expanded = expandedSet.has(event.id);
          const selected = selectedEventId === event.id;
          const detailId = `${id}-${event.id}-detail`;
          return (
            <li key={event.id} className="relative">
              <span
                aria-hidden="true"
                className={cx(
                  "absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-background",
                  selected ? "bg-content-primary" : "bg-content-tertiary",
                )}
              />
              <button
                type="button"
                className={cx(
                  "w-full rounded-card-sm text-left hover:bg-surface-secondary",
                  selected && "bg-surface-secondary",
                )}
                onClick={() => select(event.id)}
                aria-current={selected ? "true" : undefined}
              >
                <div className="flex items-center justify-between gap-2 px-2 py-1">
                  <span>
                    <span className="font-medium">{event.title}</span>
                    {event.actor && <span className="ml-2 text-xs text-content-tertiary">{event.actor}</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    {event.status && (
                      <StatusBadge label={event.status[0]!.toUpperCase() + event.status.slice(1)} status={event.status} />
                    )}
                    <time dateTime={event.at} className="text-xs text-content-tertiary">
                      {formatRelativeTime(event.at, nowDate)}
                    </time>
                  </span>
                </div>
              </button>
              {event.detail && (
                <div className="px-2">
                  <button
                    type="button"
                    className="text-xs text-content-secondary underline"
                    aria-expanded={expanded}
                    aria-controls={detailId}
                    onClick={() => toggle(event.id)}
                  >
                    {expanded ? "Hide detail" : "Show detail"}
                  </button>
                  <div id={detailId} hidden={!expanded} className="mt-1 text-sm text-content-secondary">
                    {event.detail}
                    {event.sources && event.sources.length > 0 && (
                      <ul className="mt-1 flex flex-wrap gap-1">
                        {event.sources.map((s: SourceRef) => (
                          <li key={s.recordId} className="rounded-pill border border-border px-2 py-0.5 text-xs">
                            {s.label}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export const timelineSpec: ComponentSpec = {
  type: "Timeline",
  tier: 1,
  description:
    "An ordered sequence of dated events about ONE subject (an issue's history, a " +
    "cycle's log), each selectable and optionally expandable to its evidence. Use for " +
    "MONITOR ('how did this get here') and INVESTIGATE ('walk me through what " +
    "happened'). Choose over DeltaList when events are ordered and about a single " +
    "subject rather than a flat feed of independent deltas across many subjects.",
  modes: ["MONITOR", "INVESTIGATE"],
  propsSchema: timelineProps,
  manipulations: [
    {
      action: "selectEvent",
      payloadSchema: z.object({ componentId: z.string(), eventId: z.string() }),
      describe: (payload) => `Focus the event ${(payload as { eventId: string }).eventId}`,
      fastPath: (payload) => {
        const { componentId, eventId } = payload as { componentId: string; eventId: string };
        return [{ op: "updateProps", id: componentId, props: { selectedEventId: eventId } }];
      },
    },
    {
      action: "expand",
      payloadSchema: z.object({ componentId: z.string(), expandedIds: z.array(z.string()) }),
      describe: (payload) => {
        const { expandedIds } = payload as { expandedIds: string[] };
        return expandedIds.length === 0 ? "Collapse all event details" : `Expand ${expandedIds.length} event(s)`;
      },
      fastPath: (payload) => {
        const { componentId, expandedIds } = payload as { componentId: string; expandedIds: string[] };
        return [{ op: "updateProps", id: componentId, props: { expandedIds } }];
      },
    },
  ],
  render: (props, ctx) => <Timeline {...timelineProps.parse(props)} ctx={ctx} />,
};
