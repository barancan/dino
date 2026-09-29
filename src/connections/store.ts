import fs from "node:fs";
import { z } from "zod";
import {
  connectionIdSchema,
  connectionStatusSchema,
  type ConnectionId,
  type ConnectionStatus,
  type CredentialStore,
} from "@/contracts";
import { ensureDinoDir, resolveStorePath } from "./paths";
import { redactSecret } from "./redact";
import { errorMessage } from "./util";
import { getProviderSpec } from "./providers/registry";

// ---------------------------------------------------------------------------
// Persisted shape. Internal only — never exported, never handed to a route.
// ---------------------------------------------------------------------------

const connectionRecordSchema = z.object({
  /** null until the user sets one. Never leaves this module except through
   *  `readSecret`, which is server-internal per the CredentialStore contract. */
  secret: z.string().nullable(),
  settings: z.record(z.string(), z.unknown()),
  health: z.enum(["unknown", "ok", "failing"]),
  lastCheckedAt: z.string().nullable(),
  lastError: z.string().nullable(),
});
type ConnectionRecord = z.infer<typeof connectionRecordSchema>;

const storeFileSchema = z.object({
  version: z.literal(1),
  /** Set once, on the first load that finds no file. Guards env bootstrap from
   *  ever silently re-applying — see `applyEnvBootstrap`. */
  bootstrapped: z.boolean(),
  connections: z.record(connectionIdSchema, connectionRecordSchema),
});
type StoreFile = z.infer<typeof storeFileSchema>;

function emptyRecord(): ConnectionRecord {
  return { secret: null, settings: {}, health: "unknown", lastCheckedAt: null, lastError: null };
}

function emptyStore(): StoreFile {
  const connections = {} as Record<ConnectionId, ConnectionRecord>;
  for (const id of connectionIdSchema.options) {
    const record = emptyRecord();
    // Pre-seed a default model choice for model-bearing providers so the settings
    // UI has something sensible selected before any secret is set. `docs` is
    // deliberately excluded — it gets no default of any kind (ADR 0005).
    const spec = getProviderSpec(id);
    if (id !== "docs" && spec.defaultModel) {
      record.settings = { model: spec.defaultModel };
    }
    connections[id] = record;
  }
  return { version: 1, bootstrapped: false, connections };
}

// ---------------------------------------------------------------------------
// Env bootstrap — optional, read once, never again (ADR 0005).
// ---------------------------------------------------------------------------

function applyEnvBootstrap(store: StoreFile): void {
  const seedSecret = (id: ConnectionId, envVar: string) => {
    const value = process.env[envVar]?.trim();
    if (value) store.connections[id].secret = value;
  };
  seedSecret("anthropic", "ANTHROPIC_API_KEY");
  seedSecret("openai", "OPENAI_API_KEY");
  seedSecret("typesafe", "TYPESAFE_API_KEY");
  seedSecret("linear", "LINEAR_API_KEY");

  // docs gets no default — bootstrap only sets it if BOTH env vars are present
  // and valid, exactly mirroring what a user would have to supply by hand.
  const root = process.env.DOCS_ROOT?.trim();
  const allowlistRaw = process.env.DOCS_ALLOWLIST?.trim();
  if (root && allowlistRaw) {
    const allowlist = allowlistRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (allowlist.length > 0) {
      const parsed = getProviderSpec("docs").settingsSchema.safeParse({ root, allowlist });
      if (parsed.success) {
        store.connections.docs.settings = parsed.data as Record<string, unknown>;
      }
      // Invalid env values are silently skipped rather than thrown: bootstrap is
      // best-effort seeding, not configuration the user can react to at startup.
    }
  }
}

// ---------------------------------------------------------------------------
// The store.
// ---------------------------------------------------------------------------

export class FileCredentialStore implements CredentialStore {
  // Serializes read-modify-write cycles within this process so concurrent API
  // calls (e.g. two settings saves in flight) can't lose an update to a race.
  // Not a cross-process lock — see ADR 0005: this is a localhost, single-caller
  // store, not a multi-writer database.
  private queue: Promise<unknown> = Promise.resolve();

  private locked<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private readFileIfExists(storePath: string): StoreFile | null {
    if (!fs.existsSync(storePath)) return null;
    const raw = fs.readFileSync(storePath, "utf8");
    return storeFileSchema.parse(JSON.parse(raw));
  }

  private writeFile(storePath: string, store: StoreFile): void {
    const tmpPath = `${storePath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { mode: 0o600 });
    fs.chmodSync(tmpPath, 0o600);
    fs.renameSync(tmpPath, storePath);
    fs.chmodSync(storePath, 0o600);
  }

  /** Loads the store, creating and/or bootstrapping it if this is the first call
   *  to ever see it. Every public method routes through this. */
  private async load(): Promise<StoreFile> {
    ensureDinoDir();
    const storePath = resolveStorePath();
    let store = this.readFileIfExists(storePath);
    if (!store) {
      store = emptyStore();
      this.writeFile(storePath, store);
    }
    if (!store.bootstrapped) {
      applyEnvBootstrap(store);
      store.bootstrapped = true;
      this.writeFile(storePath, store);
    }
    return store;
  }

  private buildStatus(store: StoreFile, id: ConnectionId): ConnectionStatus {
    const record = store.connections[id];
    let configured: boolean;
    let maskedHint: string | null = null;
    if (id === "docs") {
      configured = getProviderSpec("docs").settingsSchema.safeParse(record.settings).success;
    } else {
      configured = !!record.secret;
      if (record.secret) maskedHint = `....${record.secret.slice(-4)}`;
    }
    // Parsing through the contract schema is not just validation: a `z.object`
    // silently strips any key not declared on it. Even if a future edit here
    // accidentally spread `record` (which has `secret`) into this object, the
    // parse below drops it before it ever reaches a route response.
    return connectionStatusSchema.parse({
      id,
      configured,
      maskedHint,
      health: record.health,
      lastCheckedAt: record.lastCheckedAt,
      lastError: record.lastError,
      settings: record.settings,
    });
  }

  async status(id: ConnectionId): Promise<ConnectionStatus> {
    return this.locked(async () => {
      const store = await this.load();
      return this.buildStatus(store, id);
    });
  }

  async statusAll(): Promise<ConnectionStatus[]> {
    return this.locked(async () => {
      const store = await this.load();
      return connectionIdSchema.options.map((id) => this.buildStatus(store, id));
    });
  }

  async setSecret(id: ConnectionId, secret: string): Promise<void> {
    await this.locked(async () => {
      if (id === "docs") throw new Error("the docs connection has no secret");
      if (!secret || !secret.trim()) throw new Error("secret must be a non-empty string");
      const store = await this.load();
      store.connections[id] = {
        ...store.connections[id],
        secret,
        health: "unknown",
        lastCheckedAt: null,
        lastError: null,
      };
      this.writeFile(resolveStorePath(), store);
    });
  }

  async clearSecret(id: ConnectionId): Promise<void> {
    await this.locked(async () => {
      const store = await this.load();
      store.connections[id] = {
        ...store.connections[id],
        secret: null,
        health: "unknown",
        lastCheckedAt: null,
        lastError: null,
      };
      this.writeFile(resolveStorePath(), store);
    });
  }

  async setSettings(id: ConnectionId, settings: Record<string, unknown>): Promise<void> {
    await this.locked(async () => {
      const spec = getProviderSpec(id);
      const parsed = spec.settingsSchema.parse(settings); // throws ZodError on invalid input
      const store = await this.load();
      store.connections[id] = {
        ...store.connections[id],
        settings: parsed as Record<string, unknown>,
      };
      this.writeFile(resolveStorePath(), store);
    });
  }

  /** SERVER-SIDE ONLY. No route handler under app/api/connections may call this
   *  and put the result in a response. */
  async readSecret(id: ConnectionId): Promise<string | null> {
    return this.locked(async () => {
      const store = await this.load();
      return store.connections[id].secret;
    });
  }

  async test(id: ConnectionId): Promise<{ ok: boolean; detail: string }> {
    return this.locked(async () => {
      const store = await this.load();
      const record = store.connections[id];
      const secret = record.secret;

      if (id !== "docs" && !secret) {
        const detail = "not configured — add a key in Settings before testing";
        store.connections[id] = { ...record, health: "failing", lastCheckedAt: new Date().toISOString(), lastError: detail };
        this.writeFile(resolveStorePath(), store);
        return { ok: false, detail };
      }

      const spec = getProviderSpec(id);
      let result: { ok: boolean; detail: string };
      try {
        result = await spec.test(secret ?? "", record.settings);
      } catch (err) {
        result = { ok: false, detail: `unexpected error: ${errorMessage(err)}` };
      }

      const redactedDetail = redactSecret(result.detail, [secret]);
      store.connections[id] = {
        ...record,
        health: result.ok ? "ok" : "failing",
        lastCheckedAt: new Date().toISOString(),
        lastError: result.ok ? null : redactedDetail,
      };
      this.writeFile(resolveStorePath(), store);
      return { ok: result.ok, detail: redactedDetail };
    });
  }
}

/** Shared instance for route handlers and other packages (e.g. D's resolver,
 *  F's composer) to import directly. */
export const credentialStore = new FileCredentialStore();
