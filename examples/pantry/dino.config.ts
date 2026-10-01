// SERVER ONLY.
import { z } from "zod";
import { createCatalogMeta } from "@dino/core";
import { createDino, defineTool, type ColdStartContext, type DinoConfig } from "@dino/core/server";
import { intents, type Intent } from "./dino.intents";
import { layout } from "./dino.layout";
import { pantryTableMeta } from "./components/PantryTable.meta";
import { answerMeta } from "./components/Answer.meta";
import { stockTileMeta } from "./components/StockTile.meta";
import { recipeListMeta } from "./components/RecipeList.meta";
import { searchPantry, expiringWithinDays, toDataRecord } from "./lib/pantry";
import { searchRecipes, toDataRecord as toRecipeDataRecord } from "./lib/recipes";

/** Exported (not just the built `dino` instance) so the integration tests
 *  can reconstruct an equivalent `Dino` with a fake transport wired into
 *  `models.classifier`/`models.composer`, instead of the real
 *  env-var-sourced keys — see `dino.turn.integration.test.ts`. */
export const catalogMeta = createCatalogMeta([pantryTableMeta, answerMeta, stockTileMeta, recipeListMeta]);

export const searchPantryTool = defineTool({
  name: "search_pantry",
  kind: "fetch" as const,
  scopes: ["pantry"],
  description: "Search the pantry by item name (case-insensitive substring match). Returns matching items with quantity, unit, expiry date and location. Omit the query to list everything.",
  input: z.object({ query: z.string().optional() }),
  run: async (input) => ({ records: searchPantry(input.query).map(toDataRecord) }),
});

export const expiringItemsTool = defineTool({
  name: "expiring_items",
  kind: "fetch" as const,
  scopes: ["pantry"],
  description: "Pantry items expiring within N days (default 7), soonest first. The basis for the cold-start RESTOCK view.",
  input: z.object({ days: z.number().int().positive().optional() }),
  run: async (input) => ({ records: expiringWithinDays(input.days ?? 7).map(toDataRecord) }),
});

export const searchRecipesTool = defineTool({
  name: "search_recipes",
  kind: "fetch" as const,
  scopes: ["recipes"],
  description: "Search recipes by the pantry ingredient names they use. Returns recipes ranked by how many of the given ingredients they need. Omit ingredientNames to list every recipe.",
  input: z.object({ ingredientNames: z.array(z.string()).optional() }),
  run: async (input) => ({ records: searchRecipes(input.ingredientNames).map(toRecipeDataRecord) }),
});

export const principles: DinoConfig<Intent>["principles"] = {
  voice: "A quiet kitchen assistant. Lead with what is expiring. Never show more than one table at once.",
  layout,
  escalation: { takeoverMinConfidence: 0.75, offerMinConfidence: 0.5,
    // Held-out from the live test's utterances on purpose.
    examples: {
      text: ["is there any flour", "how many eggs are left"],
      card: ["what's about to go off", "which staples are nearly out"],
      takeover: ["plan dinners for the week", "help me use up what's expiring"],
    },
  },
};

/**
 * Deterministic, no model, no classifier call — asserted in
 * `dino.turn.integration.test.ts` with a transport spy held at zero.
 * Builds the RESTOCK surface `Docs/06-runtime-design.md`'s "Cold start"
 * describes: `expiring_items` for the table, a `StockTile` summarizing the
 * count, in `status`. This is the first content shown with NO keys
 * configured — the riskiest screen in an ambient product gets no
 * inference in its path.
 */
async function pantryColdStart(ctx: ColdStartContext<Intent>) {
  const tool = ctx.tools.find((t) => t.name === "expiring_items");
  if (!tool) return null;
  const { records } = await tool.run({ days: 7 }, {});

  const tableRecords = records.map((r) => {
    const fields = r.fields as { qty: number; unit: string; expiresAt: string; location: string };
    return { id: r.id, primary: r.title, secondary: `${fields.qty} ${fields.unit} · expires ${fields.expiresAt} · ${fields.location}` };
  });

  // `state.data` is a NESTED object addressed by DataPath (e.g.
  // "/records/pantry/item-7" -> data.records.pantry["item-7"]), not a flat
  // map of path strings — see `contracts/surface.ts`'s doc comment and
  // `surface/data-path.ts`.
  const pantryData: Record<string, unknown> = {};
  const provenance: Record<string, { sourceId: string; recordId: string; label: string }[]> = {};
  for (const r of records) {
    pantryData[r.id] = r.fields;
    provenance[`/records/pantry/${r.id}`] = [r.source];
  }
  const data = { records: { pantry: pantryData } };

  return {
    id: "cold-start",
    mode: "RESTOCK" as const,
    root: "root",
    components: {
      root: { id: "root", type: "Root", props: {}, children: ["pantry-table", "stock-tile"] },
      "pantry-table": {
        id: "pantry-table",
        type: "PantryTable",
        props: {
          id: "pantry-table",
          caption: "Expiring within 7 days",
          records: tableRecords,
          emptyState: { title: "Nothing expiring soon", description: "Everything in the pantry is good for at least another week." },
        },
        slot: "main",
      },
      "stock-tile": {
        id: "stock-tile",
        type: "StockTile",
        props: { id: "stock-tile", label: "Expiring within 7 days", value: records.length, status: records.length > 5 ? "warning" : "good" },
        slot: "status",
      },
    },
    data,
    provenance,
    revision: 0,
  };
}

// `I` is inferred from `intents` here — never annotated by the developer
// (Docs/06-runtime-design.md).
export const dino = createDino({
  intents,
  catalog: catalogMeta,
  models: {
    classifier: { provider: "typesafe", apiKey: process.env.TYPESAFE_API_KEY ?? "", model: "jev-1.13.0" },
    composer: { provider: "anthropic", apiKey: process.env.ANTHROPIC_API_KEY ?? "", model: "claude-opus-5" },
  },
  tools: [searchPantryTool, expiringItemsTool, searchRecipesTool],
  principles,
  coldStart: pantryColdStart,
});

export type AppDino = typeof dino;
