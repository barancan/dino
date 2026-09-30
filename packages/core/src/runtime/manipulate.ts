import type { SurfacePatch, SurfaceState } from "../contracts/surface";
import type { InputEvent } from "../contracts/intent";
import type { CatalogMeta } from "../catalog/catalogMeta";

export type ManipulationDispatch<I extends string = string> =
  | { kind: "fastPath"; patches: SurfacePatch<I>[] }
  | { kind: "resolve"; event: InputEvent }
  /** The emitting component id doesn't exist on the current surface, or the
   *  catalog has no spec for its type, or no manipulation is registered for
   *  this action. An internal wiring inconsistency, not a user-facing
   *  degraded state — the caller logs it and drops the event rather than
   *  routing it through the resolver as a generic manipulation (which would
   *  itself violate the "always populate description" obligation below,
   *  since there is no ManipulationSpec to describe it with). */
  | { kind: "unknown" };

/**
 * "Manipulation -> intent" — the single most important wiring in this
 * package. A click always tries `fastPath` first; only when it returns
 * `null` (or doesn't exist) does this build an `InputEvent` for the
 * resolver, and it ALWAYS calls `describe()` first and sets
 * `InputEvent.description` — skipping that drops classification to a
 * generic "user performed X on Y" string.
 *
 * Moved from `feature/poc-implementation`'s `src/shell/manipulate.ts`,
 * generalized over `I` and re-pointed at `CatalogMeta` (`ComponentMeta`, not
 * the old render-carrying `ComponentSpec`) — this package's engine never
 * needs `render` to dispatch a manipulation.
 *
 * The emit convention: a `fastPath` receives `(payload, state)` with no id
 * parameter, so every primitive that needs to target itself already puts
 * its own id in `payload.componentId`. This function does not need to
 * inject it: it's already there when a manipulation needs it, and absent
 * when it doesn't. `componentId` here — closed over the render-tree node
 * this call was made for — is what becomes `InputEvent.manipulation.componentId`,
 * independent of whether `payload` happens to carry its own copy.
 */
export function dispatchManipulation<I extends string = string>(
  componentId: string,
  action: string,
  payload: Record<string, unknown>,
  state: SurfaceState<I>,
  catalog: CatalogMeta<I>,
  now: () => string,
): ManipulationDispatch<I> {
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
