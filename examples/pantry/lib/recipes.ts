import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { DataRecord } from "@dino/core";

export interface RecipeIngredient {
  name: string;
  qty: number;
  unit: string;
}

export interface Recipe {
  id: string;
  title: string;
  minutes: number;
  tags: string[];
  ingredients: RecipeIngredient[];
}

const DATA_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "recipes.json");

let cache: Recipe[] | null = null;

function loadAll(): Recipe[] {
  if (!cache) cache = JSON.parse(readFileSync(DATA_PATH, "utf-8")) as Recipe[];
  return cache;
}

/**
 * Ranks recipes by how many of `ingredientNames` they use (case-insensitive
 * substring match on ingredient name), most matches first. No query (or no
 * matches at all) returns every recipe, un-ranked — "what could I make"
 * still needs an answer when nothing on hand happens to match.
 */
export function searchRecipes(ingredientNames?: string[]): Recipe[] {
  const all = loadAll();
  if (!ingredientNames || ingredientNames.length === 0) return all;
  const needles = ingredientNames.map((n) => n.toLowerCase());
  const scored = all.map((recipe) => {
    const score = recipe.ingredients.filter((ing) => needles.some((n) => ing.name.toLowerCase().includes(n))).length;
    return { recipe, score };
  });
  const matched = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  return (matched.length > 0 ? matched : scored).map((s) => s.recipe);
}

const SOURCE_ID = "search_recipes";

export function toDataRecord(recipe: Recipe): DataRecord {
  return {
    id: recipe.id,
    sourceId: SOURCE_ID,
    kind: "recipe",
    title: recipe.title,
    updatedAt: new Date().toISOString(),
    fields: { minutes: recipe.minutes, tags: recipe.tags, ingredients: recipe.ingredients },
    source: { sourceId: SOURCE_ID, recordId: recipe.id, label: recipe.title },
  };
}
