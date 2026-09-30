import { z } from "zod";
import type { ComponentMeta } from "@dino/core";
import { recordListProps } from "@dino/react/primitives";
import type { Intent } from "../dino.intents";

/**
 * `RecipeList` wraps the starter `RecordList` — same wrapping pattern as
 * `PantryTable`. This is the component the composer places `beside` the
 * existing RESTOCK table when `plan_meals` drills into PLAN
 * (`Docs/06-runtime-design.md`, "PLAN drilling from an expiring item — the
 * load-bearing piece"): it goes into `aside` (`dino.layout.ts`'s
 * `cardTarget` region), never `main`, so the table it was drilled FROM is
 * never touched by the same turn.
 */
export const recipeListMeta: ComponentMeta<Intent> = {
  type: "RecipeList",
  tier: 1,
  description:
    "A list of candidate recipes — name, minutes, and a short note of which on-hand ingredients they use. " +
    "Use for PLAN, placed beside whatever table the user drilled from. Never more than one per surface.",
  modes: ["PLAN"],
  propsSchema: recordListProps,
  slot: "aside",
  manipulations: [
    {
      action: "activate",
      payloadSchema: z.object({ componentId: z.string(), recordId: z.string() }),
      describe: (payload) => `Open recipe ${(payload as { recordId: string }).recordId}`,
      fastPath: (payload) => {
        const { recordId } = payload as { recordId: string };
        return [{ op: "updateData", path: "/ui/focusedRecipeId", value: recordId }];
      },
    },
  ],
};
