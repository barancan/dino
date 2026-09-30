import type { ComponentMeta } from "@dino/core";
import { metricTileProps } from "@dino/react/primitives";
import type { Intent } from "../dino.intents";

/**
 * `StockTile` wraps the starter `MetricTile` — same "a kit can't know the
 * developer's intent taxonomy, the developer wraps" reasoning as
 * `PantryTable`/`Answer`. This is the component cold start places into the
 * `status` region (`dino.layout.ts`'s `allow: ["StockTile"]`) — the
 * "riskiest screen in an ambient product" gets a real, non-empty tile with
 * zero model calls in its path.
 */
export const stockTileMeta: ComponentMeta<Intent> = {
  type: "StockTile",
  tier: 1,
  description: "A single headline number — how many pantry items are expiring soon. Use in RESTOCK, at most one per surface.",
  modes: ["RESTOCK"],
  propsSchema: metricTileProps,
  slot: "status",
};
