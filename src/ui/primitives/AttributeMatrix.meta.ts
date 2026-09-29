import { z } from "zod";
import { statusSchema } from "./shared/StatusBadge";
import type { ComponentMeta } from "../componentMeta";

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

export const attributeMatrixMeta: ComponentMeta = {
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
};
