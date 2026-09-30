import type { RenderContext } from "@dino/core";

/** A `RenderContext` that does nothing — for previews and tests that don't
 *  assert on interaction reporting. Every call is still observable via the
 *  optional spy hooks, so tests CAN assert on it when they need to. */
export function noopRenderContext(overrides?: Partial<RenderContext>): RenderContext {
  return {
    reportInteraction: () => {},
    emit: () => {},
    ...overrides,
  };
}
