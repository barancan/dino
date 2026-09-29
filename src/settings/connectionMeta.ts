import type { ConnectionId } from "@/contracts";

/**
 * Static display metadata for the settings page — names, ordering and which
 * connections carry a secret. Deliberately NOT derived from
 * `src/connections/providers/registry.ts`: that module (and the barrel it's
 * re-exported from) pulls in server-only packages (`@typesafe-ai/sdk`,
 * `@linear/sdk`, `node:fs`) that must never enter this "use client" bundle.
 * This is display metadata only — no credential or provider logic lives here.
 */
export interface ConnectionMeta {
  id: ConnectionId;
  name: string;
  hasSecret: boolean;
  /** Shown under the connection name — what it's for, in plain language. */
  helpText: string;
}

export const CONNECTIONS_ORDER: readonly ConnectionMeta[] = [
  {
    id: "anthropic",
    name: "Anthropic",
    hasSecret: true,
    helpText: "Composes surfaces on the Anthropic model allowlist.",
  },
  {
    id: "openai",
    name: "OpenAI",
    hasSecret: true,
    helpText: "Composes surfaces on the OpenAI model allowlist.",
  },
  {
    id: "typesafe",
    name: "Typesafe",
    hasSecret: true,
    helpText: "Jev, the intent classifier. Model is pinned, not user-selectable.",
  },
  {
    id: "linear",
    name: "Linear",
    hasSecret: true,
    helpText: "A personal API token for a single workspace.",
  },
  {
    id: "docs",
    name: "Documents",
    hasSecret: false,
    helpText: "A local folder corpus. No secret — access is a folder choice, not a key.",
  },
] as const;
