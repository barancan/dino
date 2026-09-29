"use client";

import { z } from "zod";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { StatusBadge, statusSchema } from "./shared/StatusBadge";

const columnSchema = z.object({
  key: z.string(),
  label: z.string(),
  align: z.enum(["start", "end"]).optional(),
});
export type RecordListColumn = z.infer<typeof columnSchema>;

const recordSchema = z.object({
  id: z.string(),
  primary: z.string(),
  secondary: z.string().optional(),
  /** Extra column values, keyed by `columns[].key`. */
  cells: z.record(z.string(), z.string()).optional(),
  badges: z.array(z.object({ label: z.string(), status: statusSchema.optional() })).optional(),
  /** Sort records into named sections by this label. */
  group: z.string().optional(),
  /** A value that moved since last render — never swapped silently. */
  changed: z.boolean().optional(),
  /** The underlying record was removed upstream — flagged, never disappeared. */
  deleted: z.boolean().optional(),
});
export type RecordListRecord = z.infer<typeof recordSchema>;

export const recordListProps = z.object({
  id: z.string(),
  /** Accessible name for the list/table — required, spoken by screen readers. */
  caption: z.string(),
  records: z.array(recordSchema),
  /** Extra columns beyond primary/secondary/badges. Omit for a plain two-line list. */
  columns: z.array(columnSchema).optional(),
  density: z.enum(["compact", "comfortable"]).optional(),
  selectable: z.enum(["none", "single", "multi"]).optional(),
  selectedIds: z.array(z.string()).optional(),
  sortBy: z.string().optional(),
  sortDirection: z.enum(["asc", "desc"]).optional(),
  /** Column keys that render a sort button in their header. */
  sortableColumns: z.array(z.string()).optional(),
  emptyState: z.object({ title: z.string(), description: z.string().optional() }).optional(),
});
export type RecordListProps = z.infer<typeof recordListProps>;

export interface RecordListComponentProps extends RecordListProps {
  ctx?: RenderContext;
}

function groupRecords(records: RecordListRecord[]): Array<[string | null, RecordListRecord[]]> {
  const order: Array<string | null> = [];
  const byGroup = new Map<string | null, RecordListRecord[]>();
  for (const r of records) {
    const key = r.group ?? null;
    if (!byGroup.has(key)) {
      byGroup.set(key, []);
      order.push(key);
    }
    byGroup.get(key)!.push(r);
  }
  return order.map((k) => [k, byGroup.get(k)!]);
}

export function RecordList({
  id,
  caption,
  records,
  columns = [],
  density = "comfortable",
  selectable = "none",
  selectedIds = [],
  sortBy,
  sortDirection = "asc",
  sortableColumns = [],
  emptyState,
  ctx = noopRenderContext(),
}: RecordListComponentProps) {
  const selectedSet = new Set(selectedIds);
  const rowPad = density === "compact" ? "py-1.5" : "py-3";

  const emitSelection = (nextIds: string[]) => {
    ctx.reportInteraction("selecting");
    ctx.emit("select", { componentId: id, selectedIds: nextIds });
  };

  const toggleRow = (recordId: string) => {
    if (selectable === "single") {
      emitSelection(selectedSet.has(recordId) ? [] : [recordId]);
    } else if (selectable === "multi") {
      const next = new Set(selectedSet);
      if (next.has(recordId)) next.delete(recordId);
      else next.add(recordId);
      emitSelection([...next]);
    }
  };

  const activate = (recordId: string) => {
    ctx.reportInteraction("selecting");
    ctx.emit("activate", { componentId: id, recordId });
  };

  const requestSort = (column: string) => {
    const direction: "asc" | "desc" = sortBy === column && sortDirection === "asc" ? "desc" : "asc";
    ctx.emit("sort", { componentId: id, column, direction });
  };

  if (records.length === 0) {
    return (
      <div role="status" className="rounded-card border border-dashed border-border p-6 text-center">
        <p className="font-semibold">{emptyState?.title ?? "Nothing here yet"}</p>
        {emptyState?.description && <p className="mt-1 text-sm text-content-secondary">{emptyState.description}</p>}
      </div>
    );
  }

  const groups = groupRecords(records);

  return (
    <table className="w-full border-collapse text-sm">
      <caption className="mb-2 text-left text-xs font-semibold uppercase tracking-[-0.32px] text-content-tertiary">
        {caption}
      </caption>
      <thead>
        <tr className="border-b border-border text-left text-content-secondary">
          {selectable !== "none" && (
            <th scope="col" className="w-8 py-2">
              <span className="sr-only">Select</span>
            </th>
          )}
          <th scope="col" className="py-2 font-medium">
            {sortableColumns.includes("primary") ? (
              <SortButton label="Name" active={sortBy === "primary"} direction={sortDirection} onClick={() => requestSort("primary")} />
            ) : (
              "Name"
            )}
          </th>
          {columns.map((col) => (
            <th
              key={col.key}
              scope="col"
              className={cx("py-2 font-medium", col.align === "end" && "text-right")}
              aria-sort={sortBy === col.key ? (sortDirection === "asc" ? "ascending" : "descending") : undefined}
            >
              {sortableColumns.includes(col.key) ? (
                <SortButton label={col.label} active={sortBy === col.key} direction={sortDirection} onClick={() => requestSort(col.key)} />
              ) : (
                col.label
              )}
            </th>
          ))}
        </tr>
      </thead>
      {groups.map(([group, groupRecordsList]) => (
        <tbody key={group ?? "__ungrouped"}>
          {group && (
            <tr>
              <td colSpan={1 + columns.length + (selectable !== "none" ? 1 : 0)} className="pt-3 pb-1 text-xs font-semibold text-content-tertiary">
                {group}
              </td>
            </tr>
          )}
          {groupRecordsList.map((record) => (
            <tr
              key={record.id}
              className={cx(
                "border-b border-border-subtle",
                record.deleted && "opacity-60",
                record.changed && "bg-surface-secondary",
              )}
              onMouseEnter={() => ctx.reportInteraction("hovering")}
              onMouseLeave={() => ctx.reportInteraction("idle")}
            >
              {selectable !== "none" && (
                <td className={rowPad}>
                  <input
                    type={selectable === "single" ? "radio" : "checkbox"}
                    name={selectable === "single" ? `${id}-selection` : undefined}
                    checked={selectedSet.has(record.id)}
                    onChange={() => toggleRow(record.id)}
                    aria-label={`Select ${record.primary}`}
                  />
                </td>
              )}
              <td className={rowPad}>
                <button type="button" className="text-left font-medium hover:underline" onClick={() => activate(record.id)}>
                  {record.primary}
                </button>
                {record.deleted && <span className="ml-2 text-xs text-content-tertiary">(removed upstream)</span>}
                {record.secondary && <div className="text-content-secondary">{record.secondary}</div>}
                {record.badges && record.badges.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {record.badges.map((b, i) => (
                      <StatusBadge key={i} label={b.label} status={b.status} />
                    ))}
                  </div>
                )}
              </td>
              {columns.map((col) => (
                <td key={col.key} className={cx(rowPad, col.align === "end" && "text-right")}>
                  {record.cells?.[col.key] ?? ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}

function SortButton({
  label,
  active,
  direction,
  onClick,
}: {
  label: string;
  active: boolean;
  direction: "asc" | "desc";
  onClick: () => void;
}) {
  return (
    <button type="button" className="inline-flex items-center gap-1 hover:text-content-primary" onClick={onClick}>
      {label}
      {active && <span aria-hidden="true">{direction === "asc" ? "↑" : "↓"}</span>}
    </button>
  );
}

export const recordListSpec: ComponentSpec = {
  type: "RecordList",
  tier: 1,
  description:
    "A sortable, optionally selectable table or list of records (issues, documents, " +
    "people) with grouping, badges and per-row activation. Use for LOCATE ('find the " +
    "issues assigned to Priya') and MONITOR ('what's in review'). Choose over " +
    "AttributeMatrix when there is one dominant identity column rather than a grid of " +
    "attributes to compare; choose over DeltaList when rows are a stable collection " +
    "rather than a feed of recent changes. Rows never disappear when their underlying " +
    "record is deleted upstream — they flag as removed instead.",
  modes: ["LOCATE", "MONITOR"],
  propsSchema: recordListProps,
  manipulations: [
    {
      action: "select",
      payloadSchema: z.object({ componentId: z.string(), selectedIds: z.array(z.string()) }),
      describe: (payload) => {
        const { selectedIds } = payload as { selectedIds: string[] };
        return selectedIds.length === 0 ? "Clear the selection" : `Select ${selectedIds.length} record(s)`;
      },
      fastPath: (payload) => {
        const { componentId, selectedIds } = payload as { componentId: string; selectedIds: string[] };
        return [{ op: "updateProps", id: componentId, props: { selectedIds } }];
      },
    },
    {
      action: "sort",
      payloadSchema: z.object({ componentId: z.string(), column: z.string(), direction: z.enum(["asc", "desc"]) }),
      describe: (payload) => {
        const { column, direction } = payload as { column: string; direction: "asc" | "desc" };
        return `Sort by ${column}, ${direction === "asc" ? "ascending" : "descending"}`;
      },
      fastPath: (payload) => {
        const { componentId, column, direction } = payload as { componentId: string; column: string; direction: "asc" | "desc" };
        return [{ op: "updateProps", id: componentId, props: { sortBy: column, sortDirection: direction } }];
      },
    },
    {
      action: "activate",
      payloadSchema: z.object({ componentId: z.string(), recordId: z.string() }),
      describe: (payload) => `Open ${(payload as { recordId: string }).recordId}`,
      fastPath: (payload) => {
        const { recordId } = payload as { recordId: string };
        return [{ op: "updateData", path: "/ui/focusedRecordId", value: recordId }];
      },
    },
  ],
  render: (props, ctx) => <RecordList {...recordListProps.parse(props)} ctx={ctx} />,
};
