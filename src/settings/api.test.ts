import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAllStatuses, fetchStatus, fetchDocsFolders, putSecret, putSettings, testConnection } from "./api";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function baseStatus(overrides: Record<string, unknown> = {}) {
  return {
    id: "anthropic",
    configured: true,
    maskedHint: "••••4f2a",
    health: "ok",
    lastCheckedAt: "2026-09-29T15:00:00Z",
    lastError: null,
    settings: { model: "claude-opus-5" },
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("settings api client", () => {
  it("fetchAllStatuses parses a valid list", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([baseStatus()]));
    vi.stubGlobal("fetch", fetchMock);
    const statuses = await fetchAllStatuses();
    expect(statuses).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/connections");
  });

  it("REGRESSION: a secret smuggled into a stubbed API response never survives parsing", async () => {
    const hostile = baseStatus({ secret: "sk-live-REAL-SECRET", apiKey: "sk-live-REAL-SECRET", token: "sk-live-REAL-SECRET" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse([hostile])));
    const statuses = await fetchAllStatuses();
    const serialized = JSON.stringify(statuses);
    expect(serialized).not.toContain("sk-live-REAL-SECRET");
    expect(statuses[0]).not.toHaveProperty("secret");
    expect(statuses[0]).not.toHaveProperty("apiKey");
    expect(statuses[0]).not.toHaveProperty("token");
  });

  it("REGRESSION: fetchStatus, putSecret and putSettings all strip a smuggled secret the same way", async () => {
    const hostile = baseStatus({ secret: "sk-live-REAL-SECRET" });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(hostile))),
    );

    const s1 = await fetchStatus("anthropic");
    const s2 = await putSecret("anthropic", "irrelevant-draft-value");
    const s3 = await putSettings("anthropic", { model: "claude-opus-5" });

    for (const s of [s1, s2, s3]) {
      expect(JSON.stringify(s)).not.toContain("sk-live-REAL-SECRET");
      expect(s).not.toHaveProperty("secret");
    }
  });

  it("putSecret sends the secret only in the request body, to the write-only route", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(baseStatus()));
    vi.stubGlobal("fetch", fetchMock);
    await putSecret("anthropic", "sk-new-value");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/connections/anthropic/secret",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ secret: "sk-new-value" }),
      }),
    );
  });

  it("putSettings PUTs to the settings sub-resource", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(baseStatus()));
    vi.stubGlobal("fetch", fetchMock);
    await putSettings("anthropic", { model: "claude-haiku-4-5" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/connections/anthropic/settings",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ settings: { model: "claude-haiku-4-5" } }) }),
    );
  });

  it("testConnection POSTs and returns ok/detail", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ ok: false, detail: "401 Unauthorized" })));
    const result = await testConnection("anthropic");
    expect(result).toEqual({ ok: false, detail: "401 Unauthorized" });
  });

  it("surfaces the server's error message on a non-ok response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "secret must be a non-empty string" }, 400)));
    await expect(putSecret("anthropic", "")).rejects.toThrow("secret must be a non-empty string");
  });

  it("fetchDocsFolders returns the folder list from the query", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ folders: ["eng", "product", "product/specs"] }));
    vi.stubGlobal("fetch", fetchMock);
    const folders = await fetchDocsFolders("/Users/me/vault");
    expect(folders).toEqual(["eng", "product", "product/specs"]);
    expect(fetchMock).toHaveBeenCalledWith("/api/packs/docs/folders?root=%2FUsers%2Fme%2Fvault");
  });
});
