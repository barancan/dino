import type { InputEvent, StateProjection } from "../../contracts/intent";
import type { SurfaceState } from "../../contracts/surface";

/**
 * Hard byte budget for the SERIALIZED projection sent as Jev `state`.
 *
 * This is an architectural requirement, not an optimization: Typesafe's own
 * jaggedness page says accuracy falls as state grows with content unrelated
 * to the decision. Jev's hard limit is 32k tokens for `state`; this budget
 * is nowhere near that ceiling on purpose — the goal is "small enough that
 * nothing unrelated to mode/rung/continuity/scope survives into the
 * request", not "under the vendor's limit".
 *
 * Moved verbatim from `feature/poc-implementation`'s
 * `src/resolver/projection.ts`, generalized over `I` and re-pointed at
 * `SourceRef.sourceId` (data sources are not a dino concept — tools are;
 * `ADR 0009`, "The `ConnectionId` split").
 */
export const PROJECTION_BYTE_BUDGET = 1024;

const MAX_EVENT_BYTES = 320;
const MAX_COMPONENT_TYPES = 12;
const MAX_TYPE_BYTES = 32;
const MAX_SCOPE_BYTES = 48;
const MAX_RECENT_INTENTS = 3;
const MAX_PAYLOAD_PREVIEW_BYTES = 120;

/** UTF-8 byte length without a Node-only `Buffer` — `TextEncoder` is a
 *  standard Web API available in both the browser and Node, so this stays
 *  isomorphic even though only the server calls it. */
function byteLength(input: string): number {
  return new TextEncoder().encode(input).length;
}

/** Truncates to at most `maxBytes` UTF-8 bytes, appending an ellipsis when
 *  it cuts. Never overshoots the budget, even for multi-byte characters —
 *  walks code points rather than slicing by index. */
function truncateToBytes(input: string, maxBytes: number): string {
  if (byteLength(input) <= maxBytes) return input;
  const ellipsisBytes = byteLength("…");
  const available = Math.max(0, maxBytes - ellipsisBytes);
  let out = "";
  for (const ch of input) {
    const candidate = out + ch;
    if (byteLength(candidate) > available) break;
    out = candidate;
  }
  return out + "…";
}

/**
 * Renders an InputEvent as the single sentence Jev sees as `state.event`.
 * The resolver does not own the component catalog's `ManipulationSpec`, so
 * this is a deliberate, generic fallback describing the manipulation from
 * the InputEvent's own fields only.
 */
function describeEvent(event: InputEvent): string {
  switch (event.kind) {
    case "utterance":
      return event.text;
    case "manipulation": {
      if (event.description) return event.description;
      let payloadPreview = "";
      try {
        payloadPreview = JSON.stringify(event.payload);
      } catch {
        payloadPreview = "";
      }
      payloadPreview = truncateToBytes(payloadPreview, MAX_PAYLOAD_PREVIEW_BYTES);
      return `User performed "${event.action}" on component ${event.componentId} with payload ${payloadPreview}`;
    }
    case "ambient":
      return event.trigger === "cold-start"
        ? "Cold start: no existing surface. Decide what to show first."
        : "Upstream data changed. Decide whether the current surface needs updating.";
  }
}

/** Deduped, order-preserving, capped component types from a flat SurfaceState. */
function componentTypesOf<I extends string>(state: SurfaceState<I> | null): string[] {
  if (!state) return [];
  const seen = new Set<string>();
  for (const component of Object.values(state.components)) {
    seen.add(component.type);
    if (seen.size >= MAX_COMPONENT_TYPES) break;
  }
  return [...seen].map((t) => truncateToBytes(t, MAX_TYPE_BYTES));
}

/**
 * The single most-referenced tool `sourceId` in provenance, standing in for
 * "what data scope is this surface currently about". No model call; purely
 * code. Null on an empty/cold surface.
 */
function activeScopeOf<I extends string>(state: SurfaceState<I> | null): string | null {
  if (!state) return null;
  const counts = new Map<string, number>();
  for (const refs of Object.values(state.provenance)) {
    for (const ref of refs) {
      counts.set(ref.sourceId, (counts.get(ref.sourceId) ?? 0) + 1);
    }
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [sourceId, count] of counts) {
    if (count > bestCount) {
      best = sourceId;
      bestCount = count;
    }
  }
  return best === null ? null : truncateToBytes(best, MAX_SCOPE_BYTES);
}

/**
 * Builds the compact projection sent as Jev `state`. NEVER a transcript
 * dump.
 */
export function buildProjection<I extends string>(
  event: InputEvent,
  state: SurfaceState<I> | null,
  recentIntents: readonly I[],
): StateProjection<I> {
  return {
    event: truncateToBytes(describeEvent(event), MAX_EVENT_BYTES),
    surfaceMode: state?.mode ?? null,
    componentTypes: componentTypesOf(state),
    activeScope: activeScopeOf(state),
    recentIntents: recentIntents.slice(-MAX_RECENT_INTENTS) as I[],
  };
}

/** Serialized byte size of a projection, exactly as it will be sent as
 *  `state`. */
export function projectionByteSize(projection: StateProjection): number {
  return byteLength(JSON.stringify(projection));
}
