import type { DataRecord } from "@/contracts/pack";
import type { ExternalChange } from "@/contracts/lifecycle";
import type { SurfacePatch } from "@/contracts/surface";

/**
 * Same convention as `src/packs/linear/core/changeDetection.ts` — duplicated
 * rather than shared across packs, deliberately: each pack owns its own
 * corner and nothing outside `src/packs/{linear,docs}` and `app/api/packs`
 * is this agent's to touch, so a shared `src/packs/shared/` module was not
 * created. See that file's docstring for the full rationale on the data-path
 * convention and the deletion-flagging behaviour.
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

export class ChangeTracker {
  #last = new Map<string, DataRecord>();

  constructor(private readonly packId: string) {}

  next(records: readonly DataRecord[], now: string): ExternalChange {
    const change = diffRecordsToChange(this.packId, this.#last, records, now);
    this.#last = new Map(records.map((r) => [r.id, r]));
    return change;
  }
}
