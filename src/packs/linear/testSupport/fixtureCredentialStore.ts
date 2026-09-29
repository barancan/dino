import type { ConnectionId, ConnectionStatus, CredentialStore } from "@/contracts/credentials";

/**
 * In-memory `CredentialStore` for tests and local composition until agent E's
 * real, file-backed implementation lands. Never reads `process.env` — the
 * hard constraint ("credentials come from `CredentialStore`, never
 * `process.env` directly") applies to this fixture too, not just the
 * adapters that consume it.
 */
export function createFixtureCredentialStore(
  seed: Partial<Record<ConnectionId, { secret?: string; settings?: Record<string, unknown> }>> = {},
): CredentialStore {
  const secrets = new Map<ConnectionId, string>();
  const settings = new Map<ConnectionId, Record<string, unknown>>();

  for (const [id, value] of Object.entries(seed) as [ConnectionId, { secret?: string; settings?: Record<string, unknown> }][]) {
    if (value.secret) secrets.set(id, value.secret);
    if (value.settings) settings.set(id, value.settings);
  }

  async function status(id: ConnectionId): Promise<ConnectionStatus> {
    const secret = secrets.get(id);
    return {
      id,
      configured: Boolean(secret) || settings.has(id),
      maskedHint: secret ? `....${secret.slice(-4)}` : null,
      health: "unknown",
      lastCheckedAt: null,
      lastError: null,
      settings: settings.get(id) ?? {},
    };
  }

  return {
    status,
    async statusAll() {
      const ids: ConnectionId[] = ["anthropic", "openai", "typesafe", "linear", "docs"];
      return Promise.all(ids.map(status));
    },
    async setSecret(id, secret) {
      secrets.set(id, secret);
    },
    async clearSecret(id) {
      secrets.delete(id);
    },
    async setSettings(id, next) {
      settings.set(id, next);
    },
    async readSecret(id) {
      return secrets.get(id) ?? null;
    },
    async test(id) {
      return secrets.has(id) || settings.has(id)
        ? { ok: true, detail: "fixture store: reachable by construction" }
        : { ok: false, detail: "fixture store: not configured" };
    },
  };
}
