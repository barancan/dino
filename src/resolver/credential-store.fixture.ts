import type { ConnectionId, ConnectionStatus, CredentialStore } from "@/contracts/credentials";

/**
 * Fixture `CredentialStore`, standing in for Agent E's real persisted store
 * (Docs/04-implementation-spec.md, "Agent E · Connections and credential
 * store"), which does not exist in this worktree yet. Everything in this
 * package is written against the `CredentialStore` INTERFACE only — swapping
 * this fixture for the real implementation later means changing one import
 * in app/api/resolve/route.ts, nothing in src/resolver.
 *
 * No live Typesafe key exists yet (see the Wave 1 brief), so by default every
 * connection — including `typesafe` — reads as unconfigured, and
 * `resolveIntent` correctly returns `IntentFailure { reason: "not_configured" }`.
 * That is real, honest behavior, not a stand-in to special-case around.
 *
 * Deliberately does NOT read `process.env` anywhere. The hard constraint is
 * "the key comes from `CredentialStore.readSecret`, never `process.env`" —
 * the safest way to guarantee that from this side of the interface is for
 * this fixture to never touch env itself. `seed` exists purely so tests (and,
 * later, whoever wires local dev before Agent E lands) can pre-populate a
 * store explicitly and visibly, never implicitly.
 */

const CONNECTION_IDS: readonly ConnectionId[] = ["anthropic", "openai", "typesafe", "linear", "docs"];

interface Entry {
  secret: string | null;
  settings: Record<string, unknown>;
  health: ConnectionStatus["health"];
  lastCheckedAt: string | null;
  lastError: string | null;
}

function maskedHint(secret: string | null): string | null {
  return secret ? `....${secret.slice(-4)}` : null;
}

export function createFixtureCredentialStore(
  seed: Partial<Record<ConnectionId, { secret?: string; settings?: Record<string, unknown> }>> = {},
): CredentialStore {
  const store = new Map<ConnectionId, Entry>(
    CONNECTION_IDS.map((id) => [
      id,
      {
        secret: seed[id]?.secret ?? null,
        settings: seed[id]?.settings ?? {},
        health: "unknown",
        lastCheckedAt: null,
        lastError: null,
      },
    ]),
  );

  const store_: CredentialStore = {
    async status(id) {
      const entry = store.get(id);
      if (!entry) throw new Error(`unknown connection: ${id}`);
      return {
        id,
        configured: entry.secret !== null,
        maskedHint: maskedHint(entry.secret),
        health: entry.health,
        lastCheckedAt: entry.lastCheckedAt,
        lastError: entry.lastError,
        settings: entry.settings,
      };
    },
    async statusAll() {
      return Promise.all(CONNECTION_IDS.map((id) => store_.status(id)));
    },
    async setSecret(id, secret) {
      const entry = store.get(id);
      if (!entry) throw new Error(`unknown connection: ${id}`);
      entry.secret = secret;
    },
    async clearSecret(id) {
      const entry = store.get(id);
      if (!entry) throw new Error(`unknown connection: ${id}`);
      entry.secret = null;
    },
    async setSettings(id, settings) {
      const entry = store.get(id);
      if (!entry) throw new Error(`unknown connection: ${id}`);
      entry.settings = settings;
    },
    async readSecret(id) {
      return store.get(id)?.secret ?? null;
    },
    async test(id) {
      const entry = store.get(id);
      if (!entry?.secret) return { ok: false, detail: "not configured" };
      return { ok: true, detail: "fixture store: secret present; no live call made" };
    },
  };

  return store_;
}
