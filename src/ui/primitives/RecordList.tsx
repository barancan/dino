"use client";

import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { StatusBadge } from "./shared/StatusBadge";
import { recordListMeta, recordListProps, type RecordListProps, type RecordListRecord } from "./RecordList.meta";

export {
  recordListProps,
  recordListMeta,
  type RecordListColumn,
  type RecordListRecord,
  type RecordListProps,
} from "./RecordList.meta";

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
  ...recordListMeta,
  render: (props, ctx) => <RecordList {...recordListProps.parse(props)} ctx={ctx} />,
};
