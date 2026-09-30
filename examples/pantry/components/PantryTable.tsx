"use client";

import { RecordList, recordListProps } from "@dino/react/primitives";
import type { ComponentSpec } from "@dino/react";
import type { Intent } from "../dino.intents";
import { pantryTableMeta } from "./PantryTable.meta";

export const pantryTableSpec: ComponentSpec<Intent> = {
  ...pantryTableMeta,
  render: (props, ctx) => <RecordList {...recordListProps.parse(props)} ctx={ctx} />,
};
