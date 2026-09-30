"use client";

import { RecordList, recordListProps } from "@dino/react/primitives";
import type { ComponentSpec } from "@dino/react";
import type { RenderContext } from "@dino/core";
import type { Intent } from "../dino.intents";
import { pantryTableMeta } from "./PantryTable.meta";

/**
 * Wraps the starter `RecordList` and ALSO renders one small "Plan meals"
 * button per row — the only UI affordance for the `plan_meals`
 * manipulation, which has no fastPath and so must go through
 * `ctx.emit`/the resolver (`PantryTable.meta.ts`). `RecordList` itself has
 * no notion of a per-row custom action beyond select/sort/activate, so this
 * is bespoke, example-owned markup, not a starter-kit change.
 */
function PlanMealsRow({ id, label, recordId, ctx }: { id: string; label: string; recordId: string; ctx: RenderContext }) {
  return (
    <button
      type="button"
      className="pantry-plan-meals-button"
      onClick={() => {
        ctx.reportInteraction("selecting");
        ctx.emit("plan_meals", { componentId: id, recordId });
      }}
    >
      Plan meals using {label}
    </button>
  );
}

export const pantryTableSpec: ComponentSpec<Intent> = {
  ...pantryTableMeta,
  render: (props, ctx) => {
    const parsed = recordListProps.parse(props);
    return (
      <div className="pantry-table-wrapper">
        <RecordList {...parsed} ctx={ctx} />
        {parsed.records.length > 0 && (
          <div className="pantry-plan-meals-row" role="group" aria-label="Plan meals from an item">
            {parsed.records.map((r) => (
              <PlanMealsRow key={r.id} id={parsed.id} label={r.primary} recordId={r.id} ctx={ctx} />
            ))}
          </div>
        )}
      </div>
    );
  },
};
