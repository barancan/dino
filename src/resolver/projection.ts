import type { InputEvent, Mode, StateProjection } from "@/contracts/intent";
import type { SurfaceState } from "@/contracts/surface";

/**
 * Hard byte budget for the SERIALIZED projection sent as Jev `state`.
 *
 * This is an architectural requirement, not an optimization: the vendor's own
 * jaggedness page says "Accuracy falls as the state grows with content
 * unrelated to the decision. Unrelated detail acts as a distractor." (see
 * Docs/02-research.md §2, and https://docs.typesafe.ai/model-jaggedness/jev-1.13).
 * Jev's hard limit is 32k tokens for `state`; this budget is nowhere near
 * that ceiling on purpose — the goal is not "under the vendor's limit", it is
 * "small enough that nothing unrelated to mode/rung/continuity/scope survives
 * into the request". See buildProjection.test.ts for the enforcement test.
 */
export const PROJECTION_BYTE_BUDGET = 1024;

const MAX_EVENT_BYTES = 320;
const MAX_COMPONENT_TYPES = 12;
const MAX_TYPE_BYTES = 32;
const MAX_SCOPE_BYTES = 48;
const MAX_RECENT_INTENTS = 3;
const MAX_PAYLOAD_PREVIEW_BYTES = 120;

/** Truncates to at most `maxBytes` UTF-8 bytes, appending an ellipsis when it
 *  cuts. Never overshoots the budget, even for multi-byte characters — walks
 *  code points rather than slicing by index, which can split a surrogate pair
 *  or leave a dangling multi-byte sequence. */
function truncateToBytes(input: string, maxBytes: number): string {
  if (Buffer.byteLength(input, "utf8") <= maxBytes) return input;
  const ellipsisBytes = Buffer.byteLength("…", "utf8");
  const available = Math.max(0, maxBytes - ellipsisBytes);
  let out = "";
  for (const ch of input) {
    const candidate = out + ch;
    if (Buffer.byteLength(candidate, "utf8") > available) break;
    out = candidate;
  }
  return out + "…";
}

/**
 * Renders an InputEvent as the single sentence Jev sees as `state.event`.
 *
 * The resolver does not own the component catalog (that's Tier 1/2, agent C),
 * so it cannot call a component's `ManipulationSpec.describe()` for a rich,
 * component-aware sentence. This is a deliberate, generic fallback: it
 * describes the manipulation from the InputEvent's own fields only. If a
 * caller already has a catalog-described sentence, it can send that as an
 * "utterance" InputEvent instead — buildProjection does not care which path
 * produced the text. See the final report / Docs/resolver.md for this as a
 * design decision the spec left open.
 */
function describeEvent(event: InputEvent): string {
  switch (event.kind) {
    case "utterance":
      return event.text;
    case "manipulation": {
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
function componentTypesOf(state: SurfaceState | null): string[] {
  if (!state) return [];
  const seen = new Set<string>();
  for (const component of Object.values(state.components)) {
    seen.add(component.type);
    if (seen.size >= MAX_COMPONENT_TYPES) break;
  }
  return [...seen].map((t) => truncateToBytes(t, MAX_TYPE_BYTES));
}

/**
 * The single most-referenced pack id in provenance, standing in for "what data
 * scope is this surface currently about". SurfaceState carries no explicit
 * "active scope" field (see src/contracts/surface.ts) — this derives one
 * deterministically from provenance, which is the only place a pack id lives
 * on the state. No model call; purely code. Null on an empty/cold surface.
 */
function activeScopeOf(state: SurfaceState | null): string | null {
  if (!state) return null;
  const counts = new Map<string, number>();
  for (const refs of Object.values(state.provenance)) {
    for (const ref of refs) {
      counts.set(ref.packId, (counts.get(ref.packId) ?? 0) + 1);
    }
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [packId, count] of counts) {
    if (count > bestCount) {
      best = packId;
      bestCount = count;
    }
  }
  return best === null ? null : truncateToBytes(best, MAX_SCOPE_BYTES);
}

/**
 * Builds the compact projection sent as Jev `state`. NEVER a transcript dump —
 * see Docs/01-architecture.md, "State projection".
 *
 * - event: the utterance, or a generic sentence rendering of a manipulation or
 *   ambient trigger (see describeEvent above).
 * - surfaceMode / componentTypes / activeScope: a summary of the surface, not
 *   the surface itself. No props, no data, no provenance.
 * - recentIntents: labels only, max 3, capped again here even though the
 *   caller-supplied array should already respect the contract's max(3) — never
 *   trust an upstream cap to hold.
 */
export function buildProjection(
  event: InputEvent,
  state: SurfaceState | null,
  recentIntents: readonly Mode[],
): StateProjection {
  return {
    event: truncateToBytes(describeEvent(event), MAX_EVENT_BYTES),
    surfaceMode: state?.mode ?? null,
    componentTypes: componentTypesOf(state),
    activeScope: activeScopeOf(state),
    recentIntents: recentIntents.slice(-MAX_RECENT_INTENTS) as Mode[],
  };
}

/** Serialized byte size of a projection, exactly as it will be sent as
 *  `state`. Exported so the byte-budget test measures the real wire size,
 *  not an approximation of it. */
export function projectionByteSize(projection: StateProjection): number {
  return Buffer.byteLength(JSON.stringify(projection), "utf8");
}
