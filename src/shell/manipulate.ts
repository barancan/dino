import type { SurfacePatch, SurfaceState } from "@/contracts/surface";
import type { ComponentCatalog } from "@/contracts/component";
import type { InputEvent } from "@/contracts/intent";

export type ManipulationDispatch =
  | { kind: "fastPath"; patches: SurfacePatch[] }
  | { kind: "resolve"; event: InputEvent }
  /** The emitting component id doesn't exist on the current surface, or the
   *  catalog has no spec for its type, or no manipulation is registered for
   *  this action. An internal wiring inconsistency, not a user-facing
   *  degraded state — `Shell.tsx` logs it and drops the event rather than
   *  routing it through the resolver as a generic manipulation (which would
   *  itself violate the "always populate description" obligation below,
   *  since there is no ManipulationSpec to describe it with). */
  | { kind: "unknown" };

/**
 * "Manipulation → intent" (Agent G requirement 4) — the single most
 * important wiring in this package. A click always tries `fastPath` first;
 * only when it returns `null` (or doesn't exist) does this build an
 * `InputEvent` for the resolver, and it ALWAYS calls `describe()` first and
 * sets `InputEvent.description` — skipping that drops classification to a
 * generic "user performed X on Y" string (see `src/contracts/intent.ts`'s
 * doc comment on `description`).
 *
 * The emit convention (Docs/01-architecture.md, "The emit convention"): a
 * `fastPath` receives `(payload, state)` with no id parameter, so every
 * Tier 1 primitive that needs to target itself already puts its own id in
 * `payload.componentId` (confirmed in C's primitives — RecordList, DeltaList,
 * MetricTile, ProposalCard all do this). This function does not need to
 * inject it: it's already there when a manipulation needs it, and absent
 * when it doesn't (e.g. Prose's `citeSource`, which targets fixed global UI
 * state, not a specific instance). `componentId` here — closed over the
 * render-tree node this `RenderContext` was created for — is what becomes
 * `InputEvent.manipulation.componentId`, independent of whether `payload`
 * happens to carry its own copy.
 */
export function dispatchManipulation(
  componentId: string,
  action: string,
  payload: Record<string, unknown>,
  state: SurfaceState,
  catalog: ComponentCatalog,
  now: () => string,
): ManipulationDispatch {
  const component = state.components[componentId];
  const spec = component ? catalog.get(component.type) : undefined;
  const manipulation = spec?.manipulations?.find((m) => m.action === action);
  if (!manipulation) return { kind: "unknown" };

  if (manipulation.fastPath) {
    const patches = manipulation.fastPath(payload, state);
    if (patches !== null) return { kind: "fastPath", patches };
  }

  const description = manipulation.describe(payload, { state });
  return {
    kind: "resolve",
    event: { kind: "manipulation", componentId, action, payload, description, at: now() },
  };
}
