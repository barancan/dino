import type { InteractionState } from "../contracts/lifecycle";
import type { SurfacePatch } from "../contracts/surface";

/**
 * ADR 0006, treated as a P0: "the thing being touched never moves while it
 * is being touched." Pure state + transition functions so the freeze
 * discipline is provable without React or a browser — `DinoProvider` holds
 * this in a ref and calls these on every `RenderContext.reportInteraction` /
 * external-change tick.
 *
 * Moved verbatim from `feature/poc-implementation`'s `src/shell/interactionFreeze.ts`.
 *
 * A batch is FIFO: patches "must then apply in order" is `drained` returning
 * `pending` in the order it was enqueued, never reordered or coalesced.
 */
export interface FreezeQueue<I extends string = string> {
  readonly interaction: InteractionState;
  readonly pending: readonly (readonly SurfacePatch<I>[])[];
}

export function createFreezeQueue<I extends string = string>(): FreezeQueue<I> {
  return { interaction: "idle", pending: [] };
}

/**
 * Reports the interaction state. Transitioning INTO "idle" from anything
 * else drains the queue — the caller applies `drained`, in order, then
 * discards it; the returned `queue` is already empty. Any other transition
 * (idle -> non-idle, or between two non-idle states, e.g. hovering ->
 * selecting mid-drag) just updates `interaction` and keeps `pending` as is.
 */
export function reportInteraction<I extends string = string>(
  queue: FreezeQueue<I>,
  next: InteractionState,
): { queue: FreezeQueue<I>; drained: readonly (readonly SurfacePatch<I>[])[] } {
  if (next === "idle" && queue.interaction !== "idle") {
    return { queue: { interaction: "idle", pending: [] }, drained: queue.pending };
  }
  return { queue: { interaction: next, pending: queue.pending }, drained: [] };
}

/**
 * Submits an external-change batch. `applyNow` is `true` only when nothing
 * is being touched; otherwise the batch is appended to `queue.pending` and
 * the caller must NOT apply it until a later `reportInteraction` drains it.
 *
 * Never used for the user's OWN manipulation (`fastPath`/resolved patches) —
 * those apply immediately regardless of interaction state, because the
 * manipulation IS the interaction; freeze exists to protect against
 * EXTERNAL changes arriving mid-touch, not against the touch itself.
 */
export function submitExternalBatch<I extends string = string>(
  queue: FreezeQueue<I>,
  batch: readonly SurfacePatch<I>[],
): { applyNow: boolean; queue: FreezeQueue<I> } {
  if (queue.interaction === "idle") return { applyNow: true, queue };
  return { applyNow: false, queue: { interaction: queue.interaction, pending: [...queue.pending, batch] } };
}
