import { z } from "zod";
import { surfaceStateSchema, surfacePatchSchema, sourceRefSchema } from "./surface";

/**
 * Surfaces are EPHEMERAL by default. Back and forward work within a session;
 * nothing survives a close unless pinned.
 *
 * Ephemeral-by-default rather than auto-save because most surfaces are thinking,
 * not filing — a workspace that keeps everything becomes a graveyard within a
 * week. What gets pinned is signal: it is the surface-level expression of the
 * same ratchet that governs the component library.
 */
export const pinnedSurfaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  pinnedAt: z.string(),
  state: surfaceStateSchema,
});
export type PinnedSurface = z.infer<typeof pinnedSurfaceSchema>;

/**
 * Emitted by adapters when upstream data moves.
 *
 * Note what this is: the SAME primitive as a user manipulation. Both are patches
 * against the same surface state. Liveness costs no new machinery — it exercises
 * the machinery that already exists.
 *
 * Adapters must emit only what CHANGED. A full re-fetch that re-emits everything
 * floods the shell's queue and defeats interaction freeze.
 */
export const externalChangeSchema = z.object({
  packId: z.string(),
  recordIds: z.array(z.string()),
  at: z.string(),
  patches: z.array(surfacePatchSchema),
});
export type ExternalChange = z.infer<typeof externalChangeSchema>;

/**
 * The shell holds live patches while this is non-idle.
 *
 * A primitive that does not report its interaction state will have data change
 * under the user's hands. That is the single failure that makes live data
 * unusable, so this is a Tier 1 contract obligation — not a nicety.
 * See Docs/decisions/0006-live-data-with-interaction-freeze.md
 */
export const interactionStateSchema = z.enum([
  "idle",
  "hovering",
  "selecting",
  "manipulating",
]);
export type InteractionState = z.infer<typeof interactionStateSchema>;

/**
 * Disclosed to the user BEFORE an export file is written. Same consent primitive
 * as actions: the system proposes, the user approves.
 * See Docs/decisions/0007-exportable-surfaces.md
 */
export const exportManifestSchema = z.object({
  surfaceId: z.string(),
  /** Frozen, and rendered prominently. A reader must never mistake an export for
   *  the live surface it came from. */
  asOf: z.string(),
  /** What gets tree-shaken into the bundle. Not the whole catalog. */
  componentTypes: z.array(z.string()),
  recordCount: z.number().int().nonnegative(),
  sources: z.array(sourceRefSchema),
  bytes: z.number().int().nonnegative(),
});
export type ExportManifest = z.infer<typeof exportManifestSchema>;
