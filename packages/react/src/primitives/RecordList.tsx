"use client";

import { z } from "zod";
import type { RenderContext } from "@dino/core";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";

/**
 * Starter primitive, moved (component + schema) from
 * `feature/poc-implementation`'s `src/ui/primitives/RecordList.tsx`. Ships
 * with `modes: string[]` nowhere on it — a starter kit component cannot
 * know the developer's intent taxonomy; the developer wraps it in their own
 * `ComponentMeta<I>` (see `examples/pantry/components/PantryTable.meta.ts`),
 * reusing `recordListProps`/`RecordList` from here as the render.
 *
 * Uses plain CSS classes (`.dino-record-list*`, styled in `theme.css`
 * against `var(--dino-*)` tokens) rather than the POC's Tailwind utility
 * classes — `examples/pantry` has no Tailwind pipeline, and the M1 hard
 * constraint (`DinoSurface`/`DinoComposer`/`DegradedState` render with no
 * Tailwind) makes plain CSS the honest default for the whole starter kit at
 * this milestone, not just those three.
 */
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
  /** Extra columns beyond primary/secondary. Omit for a plain two-line list. */
  columns: z.array(columnSchema).optional(),
  selectable: z.enum(["none", "single", "multi"]).optional(),
  selectedIds: z.array(z.string()).optional(),
  sortBy: z.string().optional(),
  sortDirection: z.enum(["asc", "desc"]).optional(),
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
  selectable = "none",
  selectedIds = [],
  sortBy,
  sortDirection = "asc",
  sortableColumns = [],
  emptyState,
  ctx = noopRenderContext(),
}: RecordListComponentProps) {
  const selectedSet = new Set(selectedIds);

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
      <div role="status" className="dino-record-list-empty">
        <p className="dino-record-list-empty-title">{emptyState?.title ?? "Nothing here yet"}</p>
        {emptyState?.description && <p className="dino-record-list-empty-description">{emptyState.description}</p>}
      </div>
    );
  }

  const groups = groupRecords(records);

  return (
    <table className="dino-record-list">
      <caption className="dino-record-list-caption">{caption}</caption>
      <thead>
        <tr>
          {selectable !== "none" && (
            <th scope="col">
              <span className="dino-sr-only">Select</span>
            </th>
          )}
          <th scope="col">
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
              className={cx(col.align === "end" && "dino-record-list-cell-end")}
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
              <td colSpan={1 + columns.length + (selectable !== "none" ? 1 : 0)} className="dino-record-list-group">
                {group}
              </td>
            </tr>
          )}
          {groupRecordsList.map((record) => (
            <tr
              key={record.id}
              className={cx("dino-record-list-row", record.deleted && "dino-record-list-row-deleted", record.changed && "dino-record-list-row-changed")}
              onMouseEnter={() => ctx.reportInteraction("hovering")}
              onMouseLeave={() => ctx.reportInteraction("idle")}
            >
              {selectable !== "none" && (
                <td>
                  <input
                    type={selectable === "single" ? "radio" : "checkbox"}
                    name={selectable === "single" ? `${id}-selection` : undefined}
                    checked={selectedSet.has(record.id)}
                    onChange={() => toggleRow(record.id)}
                    aria-label={`Select ${record.primary}`}
                  />
                </td>
              )}
              <td>
                <button type="button" className="dino-record-list-primary" onClick={() => activate(record.id)}>
                  {record.primary}
                </button>
                {record.deleted && <span className="dino-record-list-removed">(removed upstream)</span>}
                {record.secondary && <div className="dino-record-list-secondary">{record.secondary}</div>}
              </td>
              {columns.map((col) => (
                <td key={col.key} className={cx(col.align === "end" && "dino-record-list-cell-end")}>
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
    <button type="button" className="dino-record-list-sort" onClick={onClick}>
      {label}
      {active && <span aria-hidden="true">{direction === "asc" ? "↑" : "↓"}</span>}
    </button>
  );
}
