// SHARED (client + server), pure data, no secrets — same reasoning as
// `dino.intents.ts`. `dino.config.ts` (server) reads this as
// `principles.layout`; `Workspace.tsx` (client) passes the SAME object to
// `<DinoProvider layout={layout}>` so the engine's `validateSlot` and
// `DinoSurface`'s renderer agree with the server on what a region is.
import type { Layout } from "@dino/core";

export const layout: Layout = {
  regions: {
    // The RESTOCK/FIND table, recipe cards from a PLAN drill — the default
    // region for anything that doesn't declare its own `slot`.
    main: { kind: "stack", description: "The primary content of this turn — a table, an answer block, the thing the user actually asked about." },
    // Cold start's StockTile lives here, alone — three columns, one type.
    status: { kind: "grid", columns: 3, description: "At-a-glance summary tiles. Never more than a handful.", allow: ["StockTile"] },
    // The card-target region: a `card`-rung turn may ONLY addComponent/
    // updateProps/updateData here. PLAN's recipe results land beside the
    // existing RESTOCK table by going here, not into `main`.
    aside: { kind: "stack", description: "A supplementary view beside the main content — added without disturbing it.", cardTarget: true },
  },
  default: "main",
};
