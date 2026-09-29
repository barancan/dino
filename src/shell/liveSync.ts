import type { AttentionItem } from "@/contracts/pack";
import type { SurfacePatch } from "@/contracts/surface";
import { recordDataPath } from "@/packs/linear/core/changeDetection";
import { ATTENTION_ID } from "./monitorColdStart";
import { attentionListProps } from "./attentionView";
import { statusRollupProps } from "./statusRollup";

function sameItem(a: AttentionItem, b: AttentionItem): boolean {
  return (
    a.rank === b.rank &&
    a.since === b.since &&
    a.rules.length === b.rules.length &&
    a.rules.every((r, i) => r === b.rules[i]) &&
    JSON.stringify(a.record) === JSON.stringify(b.record)
  );
}

/**
 * Recomputes the MONITOR cold start's live-data patches from a fresh
 * `AttentionItem[]` poll (Agent G requirement 9 / ADR 0006). Deterministic
 * — same invariant-3 discipline as the attention core itself: no model
 * touches this, it's a diff. Returns the FULL batch to submit through
 * `interactionFreeze.submitExternalBatch` — the caller decides whether it
 * applies now or queues, this function only decides WHAT the batch is.
 *
 * Two things happen for every item whose rank/rules/record actually
 * changed:
 *   1. `updateData` at its canonical `/packs/<packId>/records/<id>` path,
 *      carrying `sources` — same convention B's own change detection uses
 *      (`src/packs/linear/core/changeDetection.ts`), so this never drifts
 *      from how an external change is normally expressed.
 *   2. The attention `RecordList`'s `records` prop is rebuilt wholesale
 *      (not patched row-by-row — `RecordListProps.records` is one array
 *      prop) with `changed: true` on exactly the rows that moved, so the
 *      row itself visibly marks rather than silently swaps
 *      (`src/ui/primitives/RecordList.tsx` already renders `changed` as a
 *      highlight — this is that contract obligation's other half).
 *
 * An item that drops off the list entirely (resolved, reassigned away)
 * is removed from the RENDERED queue by the `records` rebuild — this is
 * NOT the same as a record being deleted upstream (RecordList.deleted),
 * which is a different, sadder case the pack's OWN `/api/packs/:pack/changes`
 * poll handles by merging `fields.deletedAt` into the canonical record
 * (ADR 0006, "nothing in use disappears") — a resolved attention item isn't
 * gone, it just no longer needs the user, which is a success state, not a
 * loss.
 */
export function attentionSyncPatches(
  previousItems: readonly AttentionItem[],
  nextItems: readonly AttentionItem[],
  now: Date,
): SurfacePatch[] {
  const previousById = new Map(previousItems.map((i) => [i.record.id, i]));
  const changedIds = new Set<string>();
  const patches: SurfacePatch[] = [];

  for (const item of nextItems) {
    const prior = previousById.get(item.record.id);
    if (!prior || !sameItem(prior, item)) {
      changedIds.add(item.record.id);
      patches.push({
        op: "updateData",
        path: recordDataPath(item.record.packId, item.record.id),
        value: item.record,
        sources: [item.record.source],
      });
    }
  }

  if (changedIds.size === 0 && previousItems.length === nextItems.length) {
    return [];
  }

  const listProps = attentionListProps(ATTENTION_ID, nextItems, now, changedIds);
  patches.push({ op: "updateProps", id: ATTENTION_ID, props: { records: listProps.records } });

  for (const metric of statusRollupProps("status", nextItems)) {
    patches.push({ op: "updateProps", id: metric.id, props: { value: metric.value, status: metric.status } });
  }

  return patches;
}
