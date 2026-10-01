"use client";

import { createDinoClient, createReactCatalog, DinoComposer, DinoProvider, DinoSurface } from "@dino/react";
import type { SurfaceState } from "@dino/core";
import { intents, type Intent } from "../dino.intents";
import { layout } from "../dino.layout";
import { pantryTableSpec } from "./PantryTable";
import { answerSpec } from "./Answer";
import { stockTileSpec } from "./StockTile";
import { recipeListSpec } from "./RecipeList";
import { recipeCardSpec } from "./RecipeCard";

const catalog = createReactCatalog([pantryTableSpec, answerSpec, stockTileSpec, recipeListSpec, recipeCardSpec]);

// `I` is inferred from `intents`/`catalog` here too — never annotated.
const client = createDinoClient({ endpoint: "/api/dino", intents, catalog });

/** `initialState` is seeded from `dino.coldStart()`, called server-side by
 *  `app/page.tsx` (a React Server Component) — deterministic, zero model or
 *  classifier calls, and no extra network round trip for the very first
 *  paint. A host that isn't Next.js/RSC-shaped would instead call
 *  `client.coldStart()` (GET .../cold-start) from an effect. */
export function Workspace({ initialState }: { initialState: SurfaceState<Intent> }) {
  return (
    <DinoProvider client={client} initialState={initialState} catalog={catalog} layout={layout}>
      <main>
        <DinoSurface />
      </main>
      <DinoComposer />
    </DinoProvider>
  );
}
