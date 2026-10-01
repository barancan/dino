import { defineIntents } from "@dino/core";

/**
 * Written the way the classifier's vendor says to when options get confused: what
 * each covers, what belongs to a NEIGHBOUR instead, and example inputs. The first
 * live run showed PLAN/FIND confusable — FIND used to say "item or recipe", so
 * "what can I cook in 20 minutes" read as a recipe lookup. Examples here are
 * deliberately NOT the utterances in classify.live.test.ts, so that run stays
 * held-out.
 */
export const intents = defineIntents({
  FIND: {
    what: "Look up whether ONE specific pantry item is in stock, how much there is, or where it is.",
    not_for: "Choosing what to cook (PLAN). What is running low or expiring across the pantry (RESTOCK).",
    examples: ["is there any cumin left", "how much rice do we have", "where did the olive oil go"],
  },
  PLAN: {
    what: "Decide WHAT TO COOK — meal or recipe ideas, given time, ingredients on hand, or a preference.",
    not_for: "Checking a single ingredient's stock (FIND). Shopping or expiry tracking (RESTOCK).",
    examples: ["ideas for a quick lunch", "what could I make with the leftover chicken", "a vegetarian dinner for four"],
  },
  RESTOCK: {
    what: "Track the pantry's state over time: what is running low, what is about to expire, what to buy.",
    not_for: "One item's current stock (FIND). Meal ideas (PLAN).",
    examples: ["what's about to go off", "anything I should pick up this weekend", "which staples are nearly out"],
  },
});

export type Intent = (typeof intents)["names"][number];
