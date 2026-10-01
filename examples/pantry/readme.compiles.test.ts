/**
 * Verifies the root README's "For developers" code block cannot drift from the real
 * code (M5, `Docs/06-runtime-design.md`): imports the EXACT symbols the README shows,
 * from the EXACT files it names, and type-checks a composition of them identical in
 * shape to `dino.config.ts` / `Workspace.tsx` / `app/api/dino/[...path]/route.ts`.
 * `pnpm --filter pantry typecheck` fails the moment any of these symbols' names or
 * shapes change — the README would then need an update, not silently go stale.
 *
 * Deliberately does NOT reconstruct a second `Dino` instance or render JSX: that would
 * be a parallel implementation to verify against, which could itself drift from
 * `dino.config.ts`. Every value-level import below comes from the REAL files.
 */
import { describe, expect, it } from "vitest";
import { defineIntents, type SurfaceState } from "@dino/core";
import { createDino, defineTool } from "@dino/core/server";
import { createDinoClient, createReactCatalog, DinoProvider, DinoSurface, DinoComposer } from "@dino/react";

// dino.intents.ts — the README's first block, verbatim symbol names.
import { intents, type Intent } from "./dino.intents";

// dino.config.ts — the README's second block. `dino` IS the real, fully-configured
// instance the app actually serves; `searchPantryTool`/`adjustStockTool` etc. are the
// real tools listed in `tools: [...]`.
import { dino, searchPantryTool, expiringItemsTool, searchRecipesTool, adjustStockTool, type AppDino } from "./dino.config";

// dino.layout.ts — used by both dino.config.ts (principles.layout) and Workspace.tsx
// (<DinoProvider layout={layout}>).
import { layout } from "./dino.layout";

// Workspace.tsx's own catalog spec imports — the README's fourth block.
import { pantryTableSpec } from "./components/PantryTable";
import { answerSpec } from "./components/Answer";
import { stockTileSpec } from "./components/StockTile";
import { recipeListSpec } from "./components/RecipeList";
import { recipeCardSpec } from "./components/RecipeCard";

describe("README's developer snippet compiles against the real code", () => {
  it("dino.intents.ts: defineIntents, Intent", () => {
    expect(typeof defineIntents).toBe("function");
    expect(intents.names).toEqual(["FIND", "PLAN", "RESTOCK"]);
    const probe: Intent = "FIND"; // type-only check: Intent must still be the real union.
    expect(intents.names).toContain(probe);
  });

  it("dino.config.ts: createDino, defineTool, the real `dino` instance and its tools", () => {
    expect(typeof createDino).toBe("function");
    expect(typeof defineTool).toBe("function");
    expect(typeof dino.handlers.next).toBe("function");
    const handlers = dino.handlers.next();
    expect(typeof handlers.GET).toBe("function");
    expect(typeof handlers.POST).toBe("function");
    for (const tool of [searchPantryTool, expiringItemsTool, searchRecipesTool, adjustStockTool]) {
      expect(typeof tool.name).toBe("string");
      expect(typeof tool.description).toBe("string");
    }
    // AppDino = typeof dino — a type-only check that the exported alias still matches.
    const typed: AppDino = dino;
    expect(typed).toBe(dino);
  });

  it("app/api/dino/[...path]/route.ts's own pattern: `export const { GET, POST } = dino.handlers.next()`", () => {
    const { GET, POST } = dino.handlers.next();
    expect(typeof GET).toBe("function");
    expect(typeof POST).toBe("function");
  });

  it("Workspace.tsx: createDinoClient, createReactCatalog, DinoProvider/DinoSurface/DinoComposer", () => {
    expect(typeof createReactCatalog).toBe("function");
    const catalog = createReactCatalog([pantryTableSpec, answerSpec, stockTileSpec, recipeListSpec, recipeCardSpec]);
    expect(catalog.list().map((c) => c.type).sort()).toEqual(["Answer", "PantryTable", "RecipeCard", "RecipeList", "StockTile"]);

    expect(typeof createDinoClient).toBe("function");
    const client = createDinoClient({ endpoint: "/api/dino", intents, catalog });
    expect(client).toBeDefined();

    // React components are functions at runtime — confirms the README's JSX line
    // (`<DinoProvider ...><DinoSurface /><DinoComposer /></DinoProvider>`) names real,
    // importable components with this exact shape.
    expect(typeof DinoProvider).toBe("function");
    expect(typeof DinoSurface).toBe("function");
    expect(typeof DinoComposer).toBe("function");

    // layout — the same object dino.config.ts's principles.layout and
    // <DinoProvider layout={layout}> both use.
    expect(Object.keys(layout.regions)).toContain("main");

    // Type-only: a SurfaceState<Intent> is the exact prop Workspace.tsx's own
    // `initialState` takes — if this stops compiling, the README's snippet is stale.
    const probe: SurfaceState<Intent> | null = null;
    expect(probe).toBeNull();
  });
});
