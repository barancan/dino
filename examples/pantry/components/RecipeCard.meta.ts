import { z } from "zod";
import type { ComponentMeta } from "@dino/core";
import type { Intent } from "../dino.intents";

/**
 * `RecipeCard` is written IN THE EXAMPLE (`Docs/06-runtime-design.md`'s M3
 * row: "`RecipeCard` written in the example"), not a starter-kit wrapper —
 * its two manipulations are the load-bearing M3 demonstration piece:
 *
 *   - `useIngredient`: a `fastPath` that toggles one ingredient's checked
 *     state LOCALLY. Never leaves the browser, same discipline as
 *     `PantryTable`'s `select`/`sort`.
 *   - `cook`: deliberately NO `fastPath`. Committing to cook a recipe is a
 *     real action with consequences (pantry stock changes) — it must
 *     `describe()` -> resolver -> composer, which PROPOSES one
 *     `adjust_stock` per ingredient rather than mutating anything directly
 *     (`Docs/06-runtime-design.md`, "The tools inversion").
 *
 * Composed directly by the composer (not nested inside `RecipeList`,
 * `Docs/06-runtime-design.md`'s "RecipeList... may render RecipeCards, or
 * RecipeCard may be composed directly — your call") — `RecordList`'s row
 * shape has no notion of a per-row ingredient checklist, and PLAN's own
 * flow is "browse candidates in RecipeList, then drill into ONE RecipeCard"
 * (an `activate` on a `RecipeList` row — already wired, M2 — is a natural
 * trigger for the composer to `addComponent` a `RecipeCard`). At most one
 * per surface, same as `StockTile`/`PantryTable`.
 */
export const recipeCardIngredientSchema = z.object({
  name: z.string(),
  qty: z.number(),
  unit: z.string(),
  /** The matching pantry item, when the composer found one via
   *  `search_pantry` — what `cook` uses to target `adjust_stock`. */
  itemId: z.string().nullable(),
  checked: z.boolean(),
});

export const recipeCardProps = z.object({
  id: z.string(),
  recipeId: z.string(),
  title: z.string(),
  minutes: z.number(),
  ingredients: z.array(recipeCardIngredientSchema),
});
export type RecipeCardProps = z.infer<typeof recipeCardProps>;

export const recipeCardMeta: ComponentMeta<Intent> = {
  type: "RecipeCard",
  tier: 1,
  description:
    "One recipe in full — ingredient checklist and a Cook button. Use for PLAN once the user has settled on a single recipe, typically after activating one from a RecipeList. At most one per surface.",
  modes: ["PLAN"],
  propsSchema: recipeCardProps,
  slot: "aside",
  manipulations: [
    {
      action: "useIngredient",
      payloadSchema: z.object({ componentId: z.string(), name: z.string() }),
      describe: (payload) => `Mark ${(payload as { name: string }).name} as used`,
      fastPath: (payload, state) => {
        const { componentId, name } = payload as { componentId: string; name: string };
        const component = state.components[componentId];
        const props = component?.props as RecipeCardProps | undefined;
        if (!props) return [];
        const ingredients = props.ingredients.map((ing) => (ing.name === name ? { ...ing, checked: !ing.checked } : ing));
        return [{ op: "updateProps", id: componentId, props: { ingredients } }];
      },
    },
    {
      // Deliberately NO fastPath — see the file doc comment above.
      action: "cook",
      payloadSchema: z.object({ componentId: z.string(), recipeId: z.string() }),
      describe: (payload, { state }) => {
        const { componentId } = payload as { componentId: string };
        const component = state.components[componentId];
        const props = component?.props as RecipeCardProps | undefined;
        const names = (props?.ingredients ?? []).map((i) => i.name).join(", ");
        return `Cook ${props?.title ?? "this recipe"}, using ${names || "its ingredients"}`;
      },
    },
  ],
};
