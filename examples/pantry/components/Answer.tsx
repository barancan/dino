"use client";

import { Prose, proseProps } from "@dino/react/primitives";
import type { ComponentSpec } from "@dino/react";
import type { Intent } from "../dino.intents";
import { answerMeta } from "./Answer.meta";

export const answerSpec: ComponentSpec<Intent> = {
  ...answerMeta,
  render: (props, ctx) => <Prose {...proseProps.parse(props)} ctx={ctx} />,
};
