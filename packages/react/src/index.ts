/**
 * `@dino/react` — `createDinoClient`, `DinoProvider` (the runtime loop),
 * `DinoSurface` (the renderer), `DinoComposer` (the default input/rail/
 * degraded-state UI), `useDino()`, and the client-side `ReactCatalog`.
 * Starter primitives live under `./primitives`; theme tokens under
 * `./theme.css`. Never imports `@dino/core/server` — keys never reach here.
 */
export { createDinoClient, type DinoClient, type DinoClientConfig } from "./client";
export { createReactCatalog, type ReactCatalog, type ComponentSpec } from "./catalog";
export {
  DinoProvider,
  useDino,
  useDinoIntent,
  type DinoContextValue,
  type DinoProviderProps,
  type TranscriptTurn,
} from "./DinoProvider";
export { DinoSurface, type DinoSurfaceProps, type RegionRenderer } from "./DinoSurface";
export { DinoComposer } from "./DinoComposer";
export { DegradedState } from "./DegradedState";
