import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { DataRecord } from "@dino/core";

export interface PantryItem {
  id: string;
  name: string;
  qty: number;
  unit: string;
  /** ISO date. */
  expiresAt: string;
  location: string;
}

const DATA_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "pantry.json");

let cache: PantryItem[] | null = null;

function loadAll(): PantryItem[] {
  if (!cache) cache = JSON.parse(readFileSync(DATA_PATH, "utf-8")) as PantryItem[];
  return cache;
}

/** Case-insensitive substring match on name; no query returns everything. */
export function searchPantry(query?: string): PantryItem[] {
  const all = loadAll();
  if (!query || query.trim() === "") return all;
  const q = query.toLowerCase();
  return all.filter((item) => item.name.toLowerCase().includes(q));
}

export function expiringWithinDays(days: number, now: Date = new Date()): PantryItem[] {
  const cutoff = now.getTime() + days * 86_400_000;
  return loadAll().filter((item) => new Date(item.expiresAt).getTime() <= cutoff);
}

const SOURCE_ID = "search_pantry";

/** The unit of grounding `search_pantry`'s tool returns — every value the
 *  composer writes must trace back to one of these via `SourceRef`. */
export function toDataRecord(item: PantryItem): DataRecord {
  return {
    id: item.id,
    sourceId: SOURCE_ID,
    kind: "pantry-item",
    title: item.name,
    updatedAt: new Date().toISOString(),
    fields: { qty: item.qty, unit: item.unit, expiresAt: item.expiresAt, location: item.location },
    source: { sourceId: SOURCE_ID, recordId: item.id, label: item.name },
  };
}
