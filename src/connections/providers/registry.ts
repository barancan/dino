import type { ConnectionId, ProviderSpec } from "@/contracts";
import { anthropicProvider } from "./anthropic";
import { openaiProvider } from "./openai";
import { typesafeProvider } from "./typesafe";
import { linearProvider } from "./linear";
import { docsProvider } from "./docs";

/**
 * Providers are a registry, not a hardcoded pair (ADR 0005). Adding a provider is
 * adding one `ProviderSpec` object here — nothing else in this package changes
 * shape.
 */
export const PROVIDER_REGISTRY: Record<ConnectionId, ProviderSpec> = {
  anthropic: anthropicProvider,
  openai: openaiProvider,
  typesafe: typesafeProvider,
  linear: linearProvider,
  docs: docsProvider,
};

export function getProviderSpec(id: ConnectionId): ProviderSpec {
  return PROVIDER_REGISTRY[id];
}
