import { readFileSync, writeFileSync } from "node:fs";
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

export function getPantryItem(id: string): PantryItem | undefined {
  return loadAll().find((item) => item.id === id);
}

/**
 * The example's one write path — `adjust_stock`'s `run`
 * (`dino.config.ts`), the ONLY code that calls this. Quantity is clamped at
 * 0 (never negative), mirroring the pattern `ActionResult.detail` already
 * documents. Writes the WHOLE file back (small example, ~40 items — no
 * need for a real datastore) and updates the in-memory cache so a
 * subsequent `searchPantry`/`expiringWithinDays` in the same process sees
 * the change immediately.
 */
export function adjustStock(itemId: string, delta: number): PantryItem | null {
  const all = loadAll();
  const idx = all.findIndex((item) => item.id === itemId);
  if (idx === -1) return null;
  const current = all[idx]!;
  const updated: PantryItem = { ...current, qty: Math.max(0, current.qty + delta) };
  const next = [...all];
  next[idx] = updated;
  writeFileSync(DATA_PATH, JSON.stringify(next, null, 2) + "\n");
  cache = next;
  return updated;
}

/** Test-only: clears the in-memory cache so a test that restored
 *  `pantry.json` on disk (after asserting a write) doesn't leave later
 *  reads seeing the stale, test-mutated in-memory copy. */
export function __resetPantryCacheForTests(): void {
  cache = null;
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
