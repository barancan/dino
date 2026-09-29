"use client";

import { z } from "zod";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { statusSchema, StatusBadge } from "./shared/StatusBadge";

const columnSchema = z.object({
  key: z.string(),
  label: z.string(),
  /** Numeric columns can shade their cells with the sequential palette — the
   *  value is ALWAYS shown as text too; the fill is never the only encoding. */
  numeric: z.boolean().optional(),
});
export type AttributeMatrixColumn = z.infer<typeof columnSchema>;

const cellSchema = z.union([z.string(), z.number()]);

const rowSchema = z.object({
  id: z.string(),
  label: z.string(),
  values: z.record(z.string(), cellSchema),
  cellStatus: z.record(z.string(), statusSchema).optional(),
});
export type AttributeMatrixRow = z.infer<typeof rowSchema>;

export const attributeMatrixProps = z.object({
  id: z.string(),
  caption: z.string(),
  /** Header label for the row-identity column, e.g. "Team", "Cohort". */
  rowLabel: z.string(),
  columns: z.array(columnSchema).min(1),
  rows: z.array(rowSchema),
  selectedRowIds: z.array(z.string()).optional(),
  emptyState: z.object({ title: z.string(), description: z.string().optional() }).optional(),
});
export type AttributeMatrixProps = z.infer<typeof attributeMatrixProps>;

export interface AttributeMatrixComponentProps extends AttributeMatrixProps {
  ctx?: RenderContext;
}

/** Bucket a normalized [0,1] value into one of the three sequential steps this
 *  catalog keeps in its token set, each with a legible paired text color. */
function heatClasses(t: number): string {
  if (t > 0.66) return "bg-viz-sequential-700 text-background";
  if (t > 0.33) return "bg-viz-sequential-500 text-background";
  return "bg-viz-sequential-100 text-content-primary";
}

function columnRange(rows: AttributeMatrixRow[], key: string): [number, number] | null {
  const values = rows.map((r) => r.values[key]).filter((v): v is number => typeof v === "number");
  if (values.length === 0) return null;
  return [Math.min(...values), Math.max(...values)];
}

export function AttributeMatrix({
  id,
  caption,
  rowLabel,
  columns,
  rows,
  selectedRowIds = [],
  emptyState,
  ctx = noopRenderContext(),
}: AttributeMatrixComponentProps) {
  const selectedSet = new Set(selectedRowIds);
  const ranges = new Map(columns.filter((c) => c.numeric).map((c) => [c.key, columnRange(rows, c.key)] as const));

  const toggleRow = (rowId: string) => {
    const next = selectedSet.has(rowId) ? selectedRowIds.filter((i) => i !== rowId) : [...selectedRowIds, rowId];
    ctx.reportInteraction("selecting");
    ctx.emit("selectRow", { componentId: id, selectedRowIds: next });
  };

  if (rows.length === 0) {
    return (
      <div role="status" className="rounded-card border border-dashed border-border p-6 text-center">
        <p className="font-semibold">{emptyState?.title ?? "Nothing to compare yet"}</p>
        {emptyState?.description && <p className="mt-1 text-sm text-content-secondary">{emptyState.description}</p>}
      </div>
    );
  }

  return (
    <table className="w-full border-collapse text-sm">
      <caption className="mb-2 text-left text-xs font-semibold uppercase tracking-[-0.32px] text-content-tertiary">
        {caption}
      </caption>
      <thead>
        <tr className="border-b border-border text-left text-content-secondary">
          <th scope="col" className="w-8 py-2">
            <span className="sr-only">Select</span>
          </th>
          <th scope="col" className="py-2 font-medium">
            {rowLabel}
          </th>
          {columns.map((col) => (
            <th key={col.key} scope="col" className="py-2 text-right font-medium">
              {col.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const selected = selectedSet.has(row.id);
          return (
            <tr key={row.id} className={cx("border-b border-border-subtle", selected && "outline outline-2 outline-content-primary")}>
              <td className="py-2">
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={() => toggleRow(row.id)}
                  aria-label={`Select ${row.label} for comparison`}
                />
              </td>
              <th scope="row" className="py-2 text-left font-medium">
                {row.label}
              </th>
              {columns.map((col) => {
                const raw = row.values[col.key];
                const status = row.cellStatus?.[col.key];
                const range = ranges.get(col.key);
                const heat =
                  col.numeric && range && typeof raw === "number" && range[1] > range[0]
                    ? heatClasses((raw - range[0]) / (range[1] - range[0]))
                    : null;
                return (
                  <td key={col.key} className={cx("px-2 py-2 text-right tabular-nums", heat)}>
                    {status ? <StatusBadge label={String(raw)} status={status} /> : String(raw ?? "—")}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export const attributeMatrixSpec: ComponentSpec = {
  type: "AttributeMatrix",
  tier: 1,
  description:
    "A grid comparing several entities across the same set of attributes, with " +
    "multi-row selection and optional heat-shaded numeric columns (always paired " +
    "with the visible number — never color alone). Use for COMPARE ('how do these " +
    "three teams stack up'). Choose over RecordList when there is a fixed set of " +
    "attributes shared by every row rather than a free-form primary/secondary line; " +
    "choose over CohortSplit when entities are being compared attribute-by-attribute " +
    "rather than split into two groups by one boundary condition.",
  modes: ["COMPARE"],
  propsSchema: attributeMatrixProps,
  manipulations: [
    {
      action: "selectRow",
      payloadSchema: z.object({ componentId: z.string(), selectedRowIds: z.array(z.string()) }),
      describe: (payload) => {
        const { selectedRowIds } = payload as { selectedRowIds: string[] };
        return selectedRowIds.length === 0 ? "Clear the comparison selection" : `Compare ${selectedRowIds.length} row(s)`;
      },
      fastPath: (payload) => {
        const { componentId, selectedRowIds } = payload as { componentId: string; selectedRowIds: string[] };
        return [{ op: "updateProps", id: componentId, props: { selectedRowIds } }];
      },
    },
  ],
  render: (props, ctx) => <AttributeMatrix {...attributeMatrixProps.parse(props)} ctx={ctx} />,
};
