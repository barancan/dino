import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { FileCredentialStore } from "./store";
import { makeTempStoreDir, removeDir } from "./test-helpers";

vi.mock("@typesafe-ai/sdk", () => ({
  TypeSafeClient: vi.fn().mockImplementation(() => ({
    models: { list: vi.fn().mockRejectedValue(new Error("no network in tests")) },
  })),
}));
vi.mock("@linear/sdk", () => ({
  LinearClient: vi.fn().mockImplementation(() => ({
    get viewer() {
      return Promise.reject(new Error("no network in tests"));
    },
  })),
}));

let dir: string;
let store: FileCredentialStore;
const ENV_KEYS = ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "TYPESAFE_API_KEY", "LINEAR_API_KEY", "DOCS_ROOT", "DOCS_ALLOWLIST"] as const;
let savedEnv: Record<string, string | undefined>;

beforeEach(() => {
  dir = makeTempStoreDir();
  process.env.DINO_STORE_PATH = dir;
  store = new FileCredentialStore();
  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  delete process.env.DINO_STORE_PATH;
  removeDir(dir);
});

describe("round trip", () => {
  it("starts unconfigured with no secret exposed anywhere", async () => {
    const status = await store.status("anthropic");
    expect(status.configured).toBe(false);
    expect(status.maskedHint).toBeNull();
    expect(JSON.stringify(status)).not.toMatch(/secret|apiKey/i);
  });

  it("setSecret -> status reflects configured + masked hint, never the raw value", async () => {
    await store.setSecret("anthropic", "sk-ant-abcdefghijklmnop4f2a");
    const status = await store.status("anthropic");
    expect(status.configured).toBe(true);
    expect(status.maskedHint).toBe("....4f2a");
    expect(JSON.stringify(status)).not.toContain("sk-ant-abcdefghijklmnop4f2a");
  });

  it("readSecret returns exactly what was set (server-internal use only)", async () => {
    await store.setSecret("openai", "the-secret-value");
    expect(await store.readSecret("openai")).toBe("the-secret-value");
  });

  it("clearSecret round-trips back to unconfigured", async () => {
    await store.setSecret("openai", "value");
    await store.clearSecret("openai");
    const status = await store.status("openai");
    expect(status.configured).toBe(false);
    expect(await store.readSecret("openai")).toBeNull();
  });

  it("setSettings persists and round-trips through statusAll", async () => {
    await store.setSettings("anthropic", { model: "claude-sonnet-5" });
    const all = await store.statusAll();
    const anthropic = all.find((s) => s.id === "anthropic");
    expect(anthropic?.settings.model).toBe("claude-sonnet-5");
  });

  it("rejects an unknown model id via the provider's settingsSchema", async () => {
    await expect(store.setSettings("anthropic", { model: "claude-made-up" })).rejects.toThrow();
  });

  it("setSecret on docs is refused — docs has no secret", async () => {
    await expect(store.setSecret("docs", "anything")).rejects.toThrow(/no secret/i);
  });
});

describe("file permissions", () => {
  it("connections.json is created 0600", async () => {
    await store.status("anthropic");
    const storePath = path.join(dir, "connections.json");
    const mode = fs.statSync(storePath).mode & 0o777;
    expect(mode).toBe(0o600);
  });

  it("stays 0600 after a write", async () => {
    await store.setSecret("linear", "value");
    const storePath = path.join(dir, "connections.json");
    const mode = fs.statSync(storePath).mode & 0o777;
    expect(mode).toBe(0o600);
  });
});

describe("env bootstrap runs once", () => {
  it("seeds from env on first load, and never again after", async () => {
    process.env.ANTHROPIC_API_KEY = "seeded-from-env";
    const first = await store.status("anthropic");
    expect(first.configured).toBe(true);
    expect(await store.readSecret("anthropic")).toBe("seeded-from-env");

    // Simulate the user clearing it, with the env var still present.
    await store.clearSecret("anthropic");

    // A brand-new store instance pointed at the same file must NOT re-seed —
    // bootstrapping is gated on the persisted `bootstrapped` flag, not on
    // whether a value happens to be set.
    const second = new FileCredentialStore();
    const status = await second.status("anthropic");
    expect(status.configured).toBe(false);
    expect(await second.readSecret("anthropic")).toBeNull();
  });

  it("seeds docs root+allowlist only when both env vars are present and valid", async () => {
    const root = makeTempStoreDir();
    fs.mkdirSync(path.join(root, "journal"));
    process.env.DOCS_ROOT = root;
    process.env.DOCS_ALLOWLIST = "journal";

    const status = await store.status("docs");
    expect(status.configured).toBe(true);
    expect(status.settings).toEqual({ root, allowlist: ["journal"] });

    removeDir(root);
  });

  it("never bootstraps docs when only one of the two env vars is set", async () => {
    process.env.DOCS_ROOT = "/tmp/whatever";
    // DOCS_ALLOWLIST intentionally absent
    const status = await store.status("docs");
    expect(status.configured).toBe(false);
  });
});

describe("docs: no defaults, traversal rejected", () => {
  let root: string;

  beforeEach(() => {
    root = makeTempStoreDir();
    fs.mkdirSync(path.join(root, "journal"));
    fs.mkdirSync(path.join(root, "cv"));
  });

  afterEach(() => removeDir(root));

  it("has no default root or allowlist", async () => {
    const status = await store.status("docs");
    expect(status.configured).toBe(false);
    expect(status.settings).toEqual({});
  });

  it("rejects an empty root", async () => {
    await expect(store.setSettings("docs", { root: "", allowlist: ["journal"] })).rejects.toThrow();
  });

  it("rejects an empty allowlist", async () => {
    await expect(store.setSettings("docs", { root, allowlist: [] })).rejects.toThrow();
  });

  it("accepts a real folder inside the root", async () => {
    await store.setSettings("docs", { root, allowlist: ["journal"] });
    const status = await store.status("docs");
    expect(status.configured).toBe(true);
  });

  it("rejects a path-traversal entry", async () => {
    await expect(
      store.setSettings("docs", { root, allowlist: ["../../etc"] }),
    ).rejects.toThrow(/outside the docs root/);
  });

  it("rejects an absolute path smuggled in as an allowlist entry", async () => {
    await expect(
      store.setSettings("docs", { root, allowlist: ["/etc/passwd"] }),
    ).rejects.toThrow();
  });

  it("rejects a symlink that escapes the root", async () => {
    const outside = makeTempStoreDir();
    fs.mkdirSync(path.join(outside, "secret-vault"));
    const linkPath = path.join(root, "escape-hatch");
    fs.symlinkSync(path.join(outside, "secret-vault"), linkPath, "dir");
    await expect(
      store.setSettings("docs", { root, allowlist: ["escape-hatch"] }),
    ).rejects.toThrow(/escapes the docs root/);
    removeDir(outside);
  });

  it("rejects a folder that does not exist", async () => {
    await expect(
      store.setSettings("docs", { root, allowlist: ["does-not-exist"] }),
    ).rejects.toThrow();
  });
});

describe("test()", () => {
  it("does not call out for an unconfigured connection", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const result = await store.test("anthropic");
    expect(result.ok).toBe(false);
    expect(result.detail).toMatch(/not configured/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("redacts a secret the provider echoes back in an error body", async () => {
    const secret = "sk-ant-super-secret-value-123456";
    await store.setSecret("anthropic", secret);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        text: () => Promise.resolve(`{"error":{"message":"invalid x-api-key: ${secret}"}}`),
      }),
    );
    const result = await store.test("anthropic");
    expect(result.ok).toBe(false);
    expect(result.detail).not.toContain(secret);

    // And the redaction is also what gets persisted as lastError.
    const status = await store.status("anthropic");
    expect(status.lastError).not.toBeNull();
    expect(status.lastError).not.toContain(secret);
    expect(status.health).toBe("failing");
  });

  it("records ok health on a successful call", async () => {
    await store.setSecret("openai", "sk-test-value");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, statusText: "OK", text: () => Promise.resolve("") }));
    const result = await store.test("openai");
    expect(result.ok).toBe(true);
    const status = await store.status("openai");
    expect(status.health).toBe("ok");
    expect(status.lastCheckedAt).not.toBeNull();
  });

  it("docs test() re-validates settings and counts markdown files without any secret", async () => {
    const root = makeTempStoreDir();
    fs.mkdirSync(path.join(root, "journal"));
    fs.writeFileSync(path.join(root, "journal", "a.md"), "# hi");
    fs.writeFileSync(path.join(root, "journal", "b.md"), "# hi");
    await store.setSettings("docs", { root, allowlist: ["journal"] });
    const result = await store.test("docs");
    expect(result.ok).toBe(true);
    expect(result.detail).toContain("2 markdown file(s)");
    removeDir(root);
  });
});
