import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDocsAdapter } from "./adapter";
import { createFixtureCredentialStore } from "../linear/testSupport/fixtureCredentialStore";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VAULT = path.join(HERE, "fixtures", "vault");

function makeAdapter(settings?: Record<string, unknown>) {
  return createDocsAdapter({
    credentialStore: createFixtureCredentialStore(
      settings ? { docs: { settings } } : {},
    ),
  });
}

describe("docs adapter", () => {
  it("satisfies DataAdapter's id/kinds surface", () => {
    const adapter = makeAdapter({ root: VAULT, allowlist: ["Notes"] });
    expect(adapter.id).toBe("docs");
    expect(adapter.kinds).toEqual(["document"]);
  });

  it("returns zero records when the docs connection is entirely unconfigured", async () => {
    const adapter = makeAdapter();
    const records = await adapter.fetch({});
    expect(records).toEqual([]);
  });

  it("returns zero records for an empty allowlist", async () => {
    const adapter = makeAdapter({ root: VAULT, allowlist: [] });
    const records = await adapter.fetch({});
    expect(records).toEqual([]);
  });

  it("never returns the sensitive fixture unless its folder was explicitly allowlisted", async () => {
    const adapter = makeAdapter({ root: VAULT, allowlist: ["Notes", "Journal"] });
    const records = await adapter.fetch({});
    expect(records.some((r) => r.id.startsWith("Private/"))).toBe(false);
  });

  it("full-text searches via BM25 and ranks the best match first", async () => {
    const adapter = makeAdapter({ root: VAULT, allowlist: ["Notes", "Journal"] });
    const records = await adapter.fetch({ text: "staleness computed" });
    expect(records.length).toBeGreaterThan(0);
    expect(records[0]?.id).toBe("Journal/2026-09-29.md");
  });

  it("filters by kind, returning [] for a kind it does not serve", async () => {
    const adapter = makeAdapter({ root: VAULT, allowlist: ["Notes"] });
    const records = await adapter.fetch({ kind: "issue" });
    expect(records).toEqual([]);
  });

  it("get() resolves a single document by its relative-path id", async () => {
    const adapter = makeAdapter({ root: VAULT, allowlist: ["Notes"] });
    const record = await adapter.get("Notes/plan.md");
    expect(record?.title).toBe("dino launch plan");
  });

  it("get() returns null, not a thrown error, for an id outside the allowlist", async () => {
    const adapter = makeAdapter({ root: VAULT, allowlist: ["Notes"] });
    const record = await adapter.get("Private/credentials.md");
    expect(record).toBeNull();
  });

  it("every record carries a resolvable source file path", async () => {
    const adapter = makeAdapter({ root: VAULT, allowlist: ["Notes"] });
    const records = await adapter.fetch({});
    for (const r of records) {
      expect(r.source.href).toBeTruthy();
      expect(path.isAbsolute(r.source.href!)).toBe(true);
    }
  });
});
