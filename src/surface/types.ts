import type { SurfacePatch, SurfaceState } from "@/contracts/surface";

export interface PatchOk {
  readonly ok: true;
  readonly state: SurfaceState;
  /** Applying this patch to `state` returns it to exactly what it was before. */
  readonly inverse: SurfacePatch;
}
export interface PatchErr {
  readonly ok: false;
  readonly error: string;
}
export type PatchResult = PatchOk | PatchErr;

export interface BatchOk {
  readonly ok: true;
  readonly state: SurfaceState;
  /** One inverse per input patch, same order as the input. To undo the whole
   *  batch, apply `[...inverse].reverse()` as a batch. */
  readonly inverse: readonly SurfacePatch[];
}
export interface BatchErr {
  readonly ok: false;
  readonly error: string;
}
export type BatchResult = BatchOk | BatchErr;
