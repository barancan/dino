import type { SurfacePatch, SurfaceState } from "../contracts/surface";

export interface PatchOk<I extends string = string> {
  readonly ok: true;
  readonly state: SurfaceState<I>;
  /**
   * Applying these, IN ORDER, to `state` returns it to exactly what it was
   * before. Non-empty. Almost always length 1 — the one case that needs more
   * than one step is `updateData` when a write both auto-vivifies/overwrites
   * through a scalar AND carries `sources`: the value's restore point and
   * the provenance key it must restore can land at different paths, which a
   * single `{path, value, sources}` patch cannot express. See README.md.
   */
  readonly inverse: readonly SurfacePatch<I>[];
}
export interface PatchErr {
  readonly ok: false;
  readonly error: string;
}
export type PatchResult<I extends string = string> = PatchOk<I> | PatchErr;

export interface BatchOk<I extends string = string> {
  readonly ok: true;
  readonly state: SurfaceState<I>;
  /** Every input patch's own inverse steps, concatenated in the same order
   *  as the input (an `updateData` patch may contribute more than one step
   *  — see `PatchOk.inverse`). To undo the whole batch, apply
   *  `[...inverse].reverse()` as a batch; a patch's own multi-step inverse
   *  is safe to reverse along with everything else — see README.md. */
  readonly inverse: readonly SurfacePatch<I>[];
}
export interface BatchErr {
  readonly ok: false;
  readonly error: string;
}
export type BatchResult<I extends string = string> = BatchOk<I> | BatchErr;
