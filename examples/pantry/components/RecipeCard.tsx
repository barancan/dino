"use client";

import type { ComponentSpec } from "@dino/react";
import type { RenderContext } from "@dino/core";
import type { Intent } from "../dino.intents";
import { recipeCardMeta, recipeCardProps, type RecipeCardProps } from "./RecipeCard.meta";

/** Render-only half — see `RecipeCard.meta.ts` for the `useIngredient`
 *  (fastPath) / `cook` (no fastPath, must reach the composer) split. */
function RecipeCardView({ id, recipeId, title, minutes, ingredients, ctx }: RecipeCardProps & { ctx: RenderContext }) {
  return (
    <div className="recipe-card">
      <div className="recipe-card-header">
        <h3 className="recipe-card-title">{title}</h3>
        <span className="recipe-card-minutes">{minutes} min</span>
      </div>
      <ul className="recipe-card-ingredients">
        {ingredients.map((ing) => (
          <li key={ing.name} className="recipe-card-ingredient">
            <label>
              <input
                type="checkbox"
                checked={ing.checked}
                onChange={() => {
                  ctx.reportInteraction("selecting");
                  ctx.emit("useIngredient", { componentId: id, name: ing.name });
                }}
              />
              {ing.qty} {ing.unit} {ing.name}
            </label>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="recipe-card-cook"
        onClick={() => {
          ctx.reportInteraction("selecting");
          ctx.emit("cook", { componentId: id, recipeId });
        }}
      >
        Cook this
      </button>
    </div>
  );
}

export const recipeCardSpec: ComponentSpec<Intent> = {
  ...recipeCardMeta,
  render: (props, ctx) => {
    const parsed = recipeCardProps.parse(props);
    return <RecipeCardView {...parsed} ctx={ctx} />;
  },
};
