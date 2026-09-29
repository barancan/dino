/**
 * dino surface composer (Agent F, scoped to MONITOR per ADR 0008). See
 * README.md for the composer/shell boundary and Docs/composer-shell.md for
 * what this looked like once built.
 */
export { createAnthropicComposer, type AnthropicComposerDeps } from "./anthropicComposer";
export { createComposerProvider, type ComposerRegistryDeps } from "./registry";
export { createCatalogValidator } from "./validator";
export { MONITOR_CATALOG_META, monitorCatalogMeta } from "./monitorCatalogMeta";
export { selectTierOne, type TierOneSelection } from "./tierOne";
export { ComposerProviderError } from "./errors";
export {
  COMPOSE_TOOL_NAME,
  composeToolJsonSchema,
  composeToolInputSchema,
  patchWireSchema,
  toSurfacePatch,
  type ComposeToolInput,
  type PatchWire,
} from "./patchSchema";
export { PatchStreamScanner } from "./incrementalPatches";
export { type ComposeFrame, composeFrameLine } from "./frame";
export { resolveThinking } from "./thinking";
export { buildSystemPrompt, buildUserContent } from "./prompt";
