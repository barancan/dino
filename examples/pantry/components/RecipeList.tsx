"use client";

import { RecordList, recordListProps } from "@dino/react/primitives";
import type { ComponentSpec } from "@dino/react";
import type { Intent } from "../dino.intents";
import { recipeListMeta } from "./RecipeList.meta";

export const recipeListSpec: ComponentSpec<Intent> = {
  ...recipeListMeta,
  render: (props, ctx) => <RecordList {...recordListProps.parse(props)} ctx={ctx} />,
};
