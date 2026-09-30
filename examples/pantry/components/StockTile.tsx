"use client";

import { MetricTile, metricTileProps } from "@dino/react/primitives";
import type { ComponentSpec } from "@dino/react";
import type { Intent } from "../dino.intents";
import { stockTileMeta } from "./StockTile.meta";

export const stockTileSpec: ComponentSpec<Intent> = {
  ...stockTileMeta,
  render: (props, ctx) => <MetricTile {...metricTileProps.parse(props)} ctx={ctx} />,
};
