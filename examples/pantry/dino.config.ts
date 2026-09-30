// SERVER ONLY.
import { z } from "zod";
import { createCatalogMeta } from "@dino/core";
import { createDino, defineTool, type DinoConfig } from "@dino/core/server";
import { intents, type Intent } from "./dino.intents";
import { pantryTableMeta } from "./components/PantryTable.meta";
import { answerMeta } from "./components/Answer.meta";
import { searchPantry, toDataRecord } from "./lib/pantry";

/** Exported (not just the built `dino` instance) so the M1 integration
 *  test can reconstruct an equivalent `Dino` with a fake transport wired
 *  into `models.classifier`/`models.composer`, instead of the real
 *  env-var-sourced keys — see `dino.turn.integration.test.ts`. */
export const catalogMeta = createCatalogMeta([pantryTableMeta, answerMeta]);

export const searchPantryTool = defineTool({
  name: "search_pantry",
  kind: "fetch" as const,
  scopes: ["pantry"],
  description: "Search the pantry by item name (case-insensitive substring match). Returns matching items with quantity, unit, expiry date and location. Omit the query to list everything.",
  input: z.object({ query: z.string().optional() }),
  run: async (input) => ({ records: searchPantry(input.query).map(toDataRecord) }),
});

export const principles: DinoConfig<Intent>["principles"] = {
  voice: "A quiet kitchen assistant. Lead with what is expiring. Never show more than one table at once.",
};

// `I` is inferred from `intents` here — never annotated by the developer
// (Docs/06-runtime-design.md).
export const dino = createDino({
  intents,
  catalog: catalogMeta,
  models: {
    classifier: { provider: "typesafe", apiKey: process.env.TYPESAFE_API_KEY ?? "", model: "jev-1.13.0" },
    composer: { provider: "anthropic", apiKey: process.env.ANTHROPIC_API_KEY ?? "", model: "claude-opus-5" },
  },
  tools: [searchPantryTool],
  principles,
});

export type AppDino = typeof dino;
