import type { DataRecord } from "@/contracts/pack";
import type { ExternalChange } from "@/contracts/lifecycle";
import type { SurfacePatch } from "@/contracts/surface";

/**
 * Pure diff between two snapshots of the same pack's records. Emits ONLY
 * what moved: a full re-fetch that re-emits everything floods the shell's
 * patch queue and defeats interaction freeze (ADR 0006).
 *
 * DESIGN DECISION (spec does not settle this): `ExternalChange.patches` are
 * `SurfacePatch[]`, which normally address a specific `SurfaceState`'s
 * component graph — something this pack has no visibility into. The
 * convention adopted here: adapters publish each record's latest value at a
 * canonical, predictable data path, `/packs/<packId>/records/<recordId>`.
 * Any surface that binds a component to that path (via `updateData`, the
 * cheap patch op that never touches the component graph) picks up the
 * change automatically — composing *which* components bind to *which*
 * record is integration work for the surface engine / composer, not this
 * pack. A removed record is never silently dropped: its last-known value is
 * kept and a `deletedAt` field is merged in, so bound components can flag it
 * rather than have it vanish (ADR 0006, "nothing in use disappears").
 */
export function recordDataPath(packId: string, recordId: string): string {
  return `/packs/${packId}/records/${recordId}`;
}

function sameRecord(a: DataRecord, b: DataRecord): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function diffRecordsToChange(
  packId: string,
  previous: ReadonlyMap<string, DataRecord>,
  next: readonly DataRecord[],
  now: string,
): ExternalChange {
  const patches: SurfacePatch[] = [];
  const changedIds: string[] = [];
  const nextIds = new Set<string>();

  for (const record of next) {
    nextIds.add(record.id);
    const prior = previous.get(record.id);
    if (!prior || !sameRecord(prior, record)) {
      patches.push({ op: "updateData", path: recordDataPath(packId, record.id), value: record });
      changedIds.push(record.id);
    }
  }

  for (const [id, prior] of previous) {
    if (nextIds.has(id)) continue;
    patches.push({
      op: "updateData",
      path: recordDataPath(packId, id),
      value: { ...prior, fields: { ...prior.fields, deletedAt: now } },
    });
    changedIds.push(id);
  }

  return { packId, recordIds: changedIds, at: now, patches };
}

/** Convenience wrapper the adapter uses to keep a rolling snapshot between
 * polls, so callers never need to manage the `Map` themselves. */
export class ChangeTracker {
  #last = new Map<string, DataRecord>();

  constructor(private readonly packId: string) {}

  /** Feeds a fresh fetch through the tracker and returns only what changed
   * since the previous call. The very first call's `patches` therefore
   * describe the whole initial snapshot — that's correct, not a bug: nothing
   * has been "seen" yet, so everything is new. */
  next(records: readonly DataRecord[], now: string): ExternalChange {
    const change = diffRecordsToChange(this.packId, this.#last, records, now);
    this.#last = new Map(records.map((r) => [r.id, r]));
    return change;
  }
}
