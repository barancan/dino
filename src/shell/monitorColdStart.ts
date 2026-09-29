import type { AttentionItem } from "@/contracts/pack";
import type { SurfaceState } from "@/contracts/surface";
import { recordDataPath } from "@/packs/linear/core/changeDetection";
import { parseDataPath, setAtPath } from "@/surface";
import { attentionListProps } from "./attentionView";
import { statusRollupProps } from "./statusRollup";

export const ROOT_ID = "root";
export const ATTENTION_ID = "attention-queue";
export const STATUS_SLOT = "status";
export const ATTENTION_SLOT = "needs-you";

/**
 * Builds the ambient MONITOR cold start deterministically — no model, no
 * network round trip beyond the attention fetch the caller already did.
 * "Precompute on data change and cache, so open is instant. Do not generate
 * on page load" (Agent G requirement 2) is why this package never calls the
 * composer for the FIRST paint: this function IS the cold start, and it's
 * pure. See Docs/composer-shell.md, "The composer/shell boundary", for why
 * that split landed here.
 *
 * Layout: `root` is a short Prose header with two children, grouped by
 * `slot` — `needs-you` (the attention queue, a RecordList) and `status`
 * (a MetricTile per rollup number). Nothing in `src/contracts/component.ts`
 * gives a `SurfaceComponent` a native notion of "these render side by side" —
 * `children` are ID references, not layout — so `slot` is what
 * `SurfaceRenderer.tsx` groups by. That's a rendering convention this
 * package owns, not a contract change.
 */
export function buildMonitorColdStart(id: string, items: readonly AttentionItem[], now: Date): SurfaceState {
  const attention = attentionListProps(ATTENTION_ID, items, now);
  const metrics = statusRollupProps("status", items);

  const components: SurfaceState["components"] = {
    [ROOT_ID]: {
      id: ROOT_ID,
      type: "Prose",
      props: {
        blocks: [
          { kind: "heading", level: 1, text: "Good to see you" },
          {
            kind: "paragraph",
            inline: [{ text: `As of ${now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} — ${items.length} item(s) need you.` }],
          },
        ],
      },
      children: [ATTENTION_ID, ...metrics.map((m) => m.id)],
    },
    [ATTENTION_ID]: { id: ATTENTION_ID, type: "RecordList", props: attention, slot: ATTENTION_SLOT },
    ...Object.fromEntries(metrics.map((m) => [m.id, { id: m.id, type: "MetricTile", props: m, slot: STATUS_SLOT }])),
  };

  // `data` is a NESTED object addressed by DataPath segments (src/surface's
  // own data-path.ts), not a flat map keyed by the literal path string —
  // `setAtPath`/`parseDataPath` are the same primitives `updateData` itself
  // uses, so this construction already matches what applying the equivalent
  // patches would have produced (there is no prior state to patch against
  // on a cold start, so this builds `SurfaceState` directly instead).
  let data: SurfaceState["data"] = {};
  const provenance: SurfaceState["provenance"] = {};
  for (const item of items) {
    const path = recordDataPath(item.record.packId, item.record.id);
    data = setAtPath(data, parseDataPath(path), item.record);
    provenance[path] = [item.record.source];
  }

  return {
    id,
    mode: "MONITOR",
    root: ROOT_ID,
    components,
    data,
    provenance,
    revision: 0,
  };
}
