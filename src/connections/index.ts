/**
 * dino credential store and provider registry (Agent E). See
 * Docs/decisions/0005-runtime-connections.md and Docs/connections.md.
 */
export { resolveStoreDir, resolveStorePath, ensureDinoDir } from "./paths";
export { redactSecret } from "./redact";
export { errorMessage, truncate } from "./util";
export { FileCredentialStore, credentialStore } from "./store";
export { PROVIDER_REGISTRY, getProviderSpec } from "./providers/registry";
export { anthropicProvider, anthropicSettingsSchema } from "./providers/anthropic";
export { openaiProvider, openaiSettingsSchema, OPENAI_DEFAULT_MODEL } from "./providers/openai";
export { typesafeProvider, typesafeSettingsSchema, TYPESAFE_MODELS } from "./providers/typesafe";
export { linearProvider, linearSettingsSchema } from "./providers/linear";
export { docsProvider, docsSettingsSchema, type DocsSettings } from "./providers/docs";
