import { z } from "zod";
import type { ComponentMeta } from "@dino/core";
import { recordListProps } from "@dino/react/primitives";
import type { Intent } from "../dino.intents";

/**
 * `PantryTable` wraps the starter `@dino/react/primitives` `RecordList` —
 * "a kit can't know the developer's intents; they wrap"
 * (`Docs/06-runtime-design.md`, "What moves"). This file is the
 * server-safe half (no React, no `"use client"`): the composer
 * (`@dino/core/server`) reads exactly this to build its catalog prompt and
 * to validate `addComponent`/`updateProps` patches. `PantryTable.tsx` adds
 * `render`.
 *
 * Manipulation actions (`select`/`sort`/`activate`) match exactly what
 * `RecordList`'s own `ctx.emit(...)` calls use — the wrapper owns the
 * `ManipulationSpec`s (fastPath + describe) because they are what makes
 * "manipulation is prompting" concrete, and the starter kit's `RecordList`
 * deliberately ships with no `ComponentMeta` of its own to attach them to.
 */
export const pantryTableMeta: ComponentMeta<Intent> = {
  type: "PantryTable",
  tier: 1,
  description:
    "A table of pantry items — name, quantity, unit, and a short note (e.g. expiry, location). " +
    "Use for FIND ('do we have paprika') and RESTOCK ('what's running low or expiring'). " +
    "Never place more than one on screen at once.",
  modes: ["FIND", "RESTOCK"],
  propsSchema: recordListProps,
  manipulations: [
    {
      action: "select",
      payloadSchema: z.object({ componentId: z.string(), selectedIds: z.array(z.string()) }),
      describe: (payload) => {
        const { selectedIds } = payload as { selectedIds: string[] };
        return selectedIds.length === 0 ? "Clear the selection" : `Select ${selectedIds.length} item(s)`;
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
