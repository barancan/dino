import { surfaceStateSchema } from "../contracts/surface";
import type { SurfaceState } from "../contracts/surface";

/** Lossless JSON serialization of a `SurfaceState`. */
export function serialize(state: SurfaceState): string {
  return JSON.stringify(state);
}

/** Parses and validates a serialized `SurfaceState`. Throws (a Zod error) if
 *  the JSON is malformed or does not conform to the contract. */
export function deserialize(json: string): SurfaceState {
  const parsed: unknown = JSON.parse(json);
  return surfaceStateSchema.parse(parsed);
}
