/**
 * `@dino/core` — isomorphic root. Zero network, zero server-only secrets;
 * safe to import from client code. `createDino`, the resolver, the composer
 * loop and request handlers live under `./server`, whose `"browser": null`
 * export condition makes a client import of that entry point fail at bundle
 * time (`package.json`).
 *
 * Re-exports every generic contract from `./contracts` (data + behavioural
 * types the whole runtime is built against — `defineIntents`, `SurfaceState`,
 * `SurfacePatch`, `ComponentMeta`, `IntentResult`, ...), plus the pure
 * engine pieces that moved verbatim from `feature/poc-implementation`'s
 * `shell/` and `ui/catalogMeta.ts` (Docs/06-runtime-design.md, "What moves").
 */
export * from "./contracts";
export * from "./surface";
export { createCatalogMeta, createCatalogValidator, type CatalogMeta } from "./catalog/catalogMeta";
export {
  createFreezeQueue,
  reportInteraction,
  submitExternalBatch,
  type FreezeQueue,
} from "./runtime/interactionFreeze";
export { dispatchManipulation, type ManipulationDispatch } from "./runtime/manipulate";
export {
  gate,
  DEFAULT_THRESHOLDS,
  DEFAULT_ESCALATION,
  type Gate,
  type GateResult,
  type GatePrimary,
  type EscalationThresholds,
} from "./runtime/confidenceGate";
export { readNdjson, ndjsonLine, ndjsonStream } from "./runtime/ndjson";
