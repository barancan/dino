// SHARED (client + server), pure data, no secrets.
import { defineIntents } from "@dino/core";

export const intents = defineIntents({
  FIND: "Find whether a specific item or recipe exists, by name or narrow filter.",
  PLAN: "Decide what to cook from what is on hand; combine pantry and recipes.",
  RESTOCK: "Track what is running low or expiring and what to buy.",
});

/** `I` inferred, never annotated — the exhaustive-switch obligation
 *  (`Docs/06-runtime-design.md`) resolves to exactly "FIND" | "PLAN" | "RESTOCK". */
export type Intent = (typeof intents)["names"][number];
