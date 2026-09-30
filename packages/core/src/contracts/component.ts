import type { z } from "zod";
import type { SurfaceState, SurfacePatch } from "./surface";
import type { InteractionState } from "./lifecycle";

/**
 * Three tiers, tried strictly in order. The model must NEVER imagine a component
 * from scratch when one already fits. See Docs/decisions/0004-three-tier-components.md
 *
 *   1  Match       retrieval over the developer's catalog, selected by the classifier
 *   2  Extend      configure and compose via deliberately wide prop surfaces
 *   3  Synthesize  deferred — the seam (`provisional`) is kept
 */
export type ComponentTier = 1 | 2 | 3;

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
   * the shell tries fastPath first and only resolves when it returns null. The
   * shell passes the emitting component's own id back through payload.componentId.
   */
  emit: (action: string, payload: unknown) => void;
}

export interface ManipulationSpec<I extends string = string> {
  /** "filter" | "expand" | "sort" | ... */
  action: string;
  payloadSchema: z.ZodType;
  /** Renders the manipulation as a sentence — literally how "manipulation is
   *  prompting" is implemented. The component tells us which sentence. */
  describe: (payload: unknown, ctx: { state: SurfaceState<I> }) => string;
  /**
   * If this returns patches, they apply directly and the resolver is never called.
   * The <50ms path, the reason most events never reach a model, and what survives
   * into an export. A primitive with no fastPath is inert in a shared file.
   */
  fastPath?: (payload: unknown, state: SurfaceState<I>) => SurfacePatch<I>[] | null;
}

/**
 * The server-safe, render-free half of a component. THE authoring format:
 * developers write `X.meta.ts` (this) and `X.tsx` (`{ ...xMeta, render }`), so
 * there is one source and the composer — which runs where React does not — reads
 * exactly this. The React binding adds `render` to make a ComponentSpec.
 */
export interface ComponentMeta<I extends string = string> {
  /** Unique catalog key. */
  type: string;
  tier: ComponentTier;
  /** Written for the MODEL, not for humans. The classifier selects over these, so
   *  it must separate this component from its neighbours. */
  description: string;
  /** Which intents may compose this. Validated against `intents` at createDino(). */
  modes: readonly I[];
  propsSchema: z.ZodType;
  manipulations?: ManipulationSpec<I>[];
  /**
   * False marks chrome — something rendered through dino for provenance and
   * consistency but never to be placed by the composer. Replaces a name-based
   * blocklist that lived in a route handler. Default true.
   */
  composable?: boolean;
  /**
   * The declared region (`principles.layout.regions` key) this component
   * type targets by default. Optional — most components don't need one.
   * When `principles.layout` is configured, `createDino` validates this
   * names a declared region at boot, throwing otherwise (M2,
   * `Docs/06-runtime-design.md`, "Fixing the four smells").
   */
  slot?: string;
}

/**
 * Lets the surface engine validate props without depending on any UI package.
 * The catalog implements it; the engine receives it by injection.
 */
export interface PatchValidator {
  validateProps(type: string, props: unknown): { ok: true } | { ok: false; error: string };
  /**
   * M2: declared-region enforcement. Optional — regions are opt-in at the
   * engine level (property tests and any caller that doesn't care about
   * layout can omit it). When present, the reducer (`surface/reducer.ts`)
   * calls this for `addComponent` (and, defensively, `moveComponent`) to
   * reject a `slot` that isn't a declared region, or a `type` outside that
   * region's `allow` list.
   */
  validateSlot?(type: string, slot: string | undefined): { ok: true } | { ok: false; error: string };
}
