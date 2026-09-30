import type { ComponentMeta } from "@dino/core";
import { proseProps } from "@dino/react/primitives";
import type { Intent } from "../dino.intents";

/**
 * `Answer` wraps the starter `Prose` — same "kit can't know the intents,
 * the developer wraps" reasoning as `PantryTable`. Available to every
 * intent: a plain-text answer can always be the right shape (M1 has no
 * separate rung-one prose tool — the composer places `Answer` as an
 * ordinary `addComponent`, like any other catalog entry).
 */
export const answerMeta: ComponentMeta<Intent> = {
  type: "Answer",
  tier: 1,
  description: "A direct text answer — heading/paragraph/list blocks, with per-span source citations. Use when there is nothing to tabulate, just a sentence or two to say.",
  modes: ["FIND", "PLAN", "RESTOCK"],
  propsSchema: proseProps,
  slot: "main",
};
