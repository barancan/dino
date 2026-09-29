import { z } from "zod";
import { statusSchema } from "./shared/StatusBadge";
import type { ComponentMeta } from "../componentMeta";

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

export const recordListMeta: ComponentMeta = {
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
};
