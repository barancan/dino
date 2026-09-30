import { z } from "zod";
import { sourceRefSchema, surfacePatchSchema } from "./surface";
import type { SurfacePatch } from "./surface";

/**
 * The shell holds live patches while this is non-idle. A primitive that does not
 * report its interaction state will have data change under the user's hands —
 * the single failure that makes live data unusable, so this is a contract
 * obligation. See Docs/decisions/0006-live-data-with-interaction-freeze.md
 */
export const interactionStateSchema = z.enum(["idle", "hovering", "selecting", "manipulating"]);
export type InteractionState = z.infer<typeof interactionStateSchema>;

/**
 * Emitted when upstream data moves — by a tool, a poll, a webhook, whatever the
 * host wires to `pushExternal`. The SAME primitive as a user manipulation: both
 * are patches against the same state. Liveness needs no new machinery.
 *
 * Emit only what CHANGED. A full re-emit floods the freeze queue.
 */
export interface ExternalChange<I extends string = string> {
  sourceId: string;
  recordIds: string[];
  at: string;
  patches: SurfacePatch<I>[];
}
export const externalChangeSchema = z.object({
  sourceId: z.string(),
  recordIds: z.array(z.string()),
  at: z.string(),
  patches: z.array(surfacePatchSchema),
});

/**
 * Export is DEFERRED (Docs/decisions/0007-exportable-surfaces.md). The manifest
 * is kept because it is the seam, and because `asOf` being required is a
 * decision worth not re-deriving: an export is frozen while its surface moves.
 */
export const exportManifestSchema = z.object({
  surfaceId: z.string(),
  asOf: z.string(),
  componentTypes: z.array(z.string()),
  recordCount: z.number().int().nonnegative(),
  sources: z.array(sourceRefSchema),
  bytes: z.number().int().nonnegative(),
});
export type ExportManifest = z.infer<typeof exportManifestSchema>;
