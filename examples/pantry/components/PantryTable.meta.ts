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
  slot: "main",
  manipulations: [
    {
      // M2's load-bearing gesture: deliberately NO fastPath. A "select"/
      // "sort"/"activate" above short-circuits before the resolver ever
      // sees it; this one must reach it, because "plan meals from this
      // expiring item" is a real change of intent (RESTOCK -> PLAN), not a
      // local prop tweak (`Docs/06-runtime-design.md`, "PLAN drilling from
      // an expiring item").
      action: "plan_meals",
      payloadSchema: z.object({ componentId: z.string(), recordId: z.string() }),
      describe: (payload, { state }) => {
        const { componentId, recordId } = payload as { componentId: string; recordId: string };
        const component = state.components[componentId];
        const records = ((component?.props as { records?: { id: string; primary: string }[] } | undefined)?.records) ?? [];
        const name = records.find((r) => r.id === recordId)?.primary ?? recordId;
        // `state.data` is NESTED (addressed by DataPath, e.g.
        // "/records/pantry/cumin-1" -> data.records.pantry["cumin-1"]),
        // not a flat map keyed by literal path strings — see
        // `contracts/surface.ts`'s doc comment.
        const pantryRecords = (state.data as { records?: { pantry?: Record<string, { expiresAt?: string }> } }).records?.pantry;
        const fields = pantryRecords?.[recordId];
        const when = fields?.expiresAt ? new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(new Date(fields.expiresAt)) : "soon";
        return `Plan meals using the ${name.toLowerCase()} that expires ${when}`;
      },
    },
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
