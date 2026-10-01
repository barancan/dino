import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

/**
 * The second write path, backing `add_to_shopping_list` (`dino.config.ts`).
 * Deliberately not a `DataRecord`-producing fetch source — the shopping
 * list isn't read back onto the surface in M3's scope, only written to, so
 * there is no `toDataRecord`/fetch tool for it (unlike `pantry.ts`).
 */
export interface ShoppingListEntry {
  id: string;
  itemName: string;
  qty: number;
  addedAt: string;
}

const DATA_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "shopping-list.json");

let cache: ShoppingListEntry[] | null = null;

function loadAll(): ShoppingListEntry[] {
  if (!cache) cache = JSON.parse(readFileSync(DATA_PATH, "utf-8")) as ShoppingListEntry[];
  return cache;
}

export function listShoppingList(): ShoppingListEntry[] {
  return loadAll();
}

/** `add_to_shopping_list`'s `run` — the only caller. */
export function addToShoppingList(itemName: string, qty: number): ShoppingListEntry {
  const all = loadAll();
  const entry: ShoppingListEntry = { id: `sl_${Date.now().toString(36)}_${all.length}`, itemName, qty, addedAt: new Date().toISOString() };
  const next = [...all, entry];
  writeFileSync(DATA_PATH, JSON.stringify(next, null, 2) + "\n");
  cache = next;
  return entry;
}

/** Test-only — see `pantry.ts`'s `__resetPantryCacheForTests` for why. */
export function __resetShoppingListCacheForTests(): void {
  cache = null;
}
