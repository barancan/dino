import { z } from "zod";

/**
 * Connections are configured at RUNTIME in the app, not through env vars.
 * Env is optional bootstrap only: read once to seed an empty store, never again.
 * See Docs/decisions/0005-runtime-connections.md
 */
export const connectionIdSchema = z.enum([
  "anthropic",
  "openai",
  "typesafe",
  "linear",
  /** Not a secret. Its settings are { root, allowlist } — neither has a default. */
  "docs",
]);
export type ConnectionId = z.infer<typeof connectionIdSchema>;

/**
 * What a read returns. NEVER contains a secret.
 *
 * There is no API route that can serve a credential, which is why the settings
 * UI has no reveal affordance rather than a disabled one.
 */
export const connectionStatusSchema = z.object({
  id: connectionIdSchema,
  configured: z.boolean(),
  /** Last 4 only, e.g. "....4f2a". Null when unconfigured. */
  maskedHint: z.string().nullable(),
  health: z.enum(["unknown", "ok", "failing"]),
  lastCheckedAt: z.string().nullable(),
  /** Must be redacted on the way out — a provider error can echo a key. */
  lastError: z.string().nullable(),
  /** Non-secret config: model id, folder allowlist, thresholds. */
  settings: z.record(z.string(), z.unknown()),
});
export type ConnectionStatus = z.infer<typeof connectionStatusSchema>;

/**
 * Behavioural contract. Secrets are write-only through every API surface built
 * on top of this: `readSecret` is server-internal and must never be reachable
 * from a route handler response.
 */
export interface CredentialStore {
  status(id: ConnectionId): Promise<ConnectionStatus>;
  statusAll(): Promise<ConnectionStatus[]>;
  setSecret(id: ConnectionId, secret: string): Promise<void>;
  clearSecret(id: ConnectionId): Promise<void>;
  setSettings(id: ConnectionId, settings: Record<string, unknown>): Promise<void>;
  /** SERVER-SIDE ONLY. */
  readSecret(id: ConnectionId): Promise<string | null>;
  /** A cheap real call proving reachability and auth. The primary debugging
   *  affordance of the whole POC. */
  test(id: ConnectionId): Promise<{ ok: boolean; detail: string }>;
}
