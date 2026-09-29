import { z } from "zod";
import type { ReactNode } from "react";
import type { Mode, SurfaceState, SurfacePatch } from "./surface";
import type { InteractionState } from "./lifecycle";

/**
 * Three tiers, tried strictly in order. The model must NEVER imagine a component
 * from scratch when one already fits.
 *
 *   1 Match     - retrieval over the hand-authored catalog, selected by a Jev Choice
 *   2 Extend    - configure and compose via deliberately wide prop surfaces
 *   3 Synthesize- only on a genuine miss; may import ONLY Tier 1 primitives,
 *                 runs sandboxed and provisional, promoted by human approval
 *
 * See Docs/decisions/0004-three-tier-components.md
 */
export const componentTierSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);
export type ComponentTier = z.infer<typeof componentTierSchema>;

/** Passed to every render. Both members are contract obligations, not options. */
export interface RenderContext {
  /**
   * The shell holds live patches while this is non-idle. A component with any
   * interactive affordance MUST call this, or data will change under the user's
   * hands. Hover, selection and drag all count.
   */
  reportInteraction: (state: InteractionState) => void;
  /**
   * How a click becomes a sentence. Emits an InputEvent of kind "manipulation";
   * the shell tries fastPath first and only resolves when it returns null.
   */
  emit: (action: string, payload: unknown) => void;
}

export interface ManipulationSpec {
  /** "filter" | "expand" | "sort" | ... */
  action: string;
  payloadSchema: z.ZodType;
  /**
   * Renders the manipulation as a sentence. This is literally how "manipulation
   * is prompting" is implemented — the component tells us which sentence.
   */
  describe: (payload: unknown, ctx: { state: SurfaceState }) => string;
  /**
   * If this returns patches, they apply directly and the resolver is never
   * called. The <50ms path, and the reason most events never reach a model.
   *
   * It is also what survives into an export — a primitive with no fastPath is
   * inert in a shared file.
   */
  fastPath?: (payload: unknown, state: SurfaceState) => SurfacePatch[] | null;
}

export interface ComponentSpec {
  /** Unique catalog key. */
  type: string;
  tier: ComponentTier;
  /**
   * Written for the MODEL, not for humans. Jev selects over these, so it must
   * separate this component from its neighbours.
   */
  description: string;
  modes: Mode[];
  propsSchema: z.ZodType;
  manipulations?: ManipulationSpec[];
  render: (props: unknown, ctx: RenderContext) => ReactNode;
}

export interface ComponentCatalog {
  list(): ComponentSpec[];
  get(type: string): ComponentSpec | undefined;
  forMode(mode: Mode): ComponentSpec[];
}

/**
 * Lets the surface engine validate props without depending on the UI package.
 * The catalog implements it; agent A receives it by injection and must not
 * import from src/ui/.
 */
export interface PatchValidator {
  validateProps(
    type: string,
    props: unknown,
  ): { ok: true } | { ok: false; error: string };
}
