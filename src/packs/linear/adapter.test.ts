import { describe, expect, it } from "vitest";
import { createLinearAdapter } from "./adapter";
import { createFixtureGateway } from "./testSupport/fixtureGateway";
import { createFixtureCredentialStore } from "./testSupport/fixtureCredentialStore";

/**
 * Exercised against committed fixtures only (see testSupport/fixtureGateway.ts)
 * — never the live Linear API. This is what "record once, commit, never hit
 * the network in CI" means in practice: the fixture gateway satisfies the
 * exact same `LinearGateway` interface the real one does.
 */
function makeAdapter() {
  return createLinearAdapter({
    credentialStore: createFixtureCredentialStore({ linear: { secret: "fixture-key" } }),
    gatewayFactory: () => createFixtureGateway(),
  });
}

describe("linear adapter", () => {
  it("satisfies DataAdapter's id/kinds surface", () => {
    const adapter = makeAdapter();
    expect(adapter.id).toBe("linear");
    expect(adapter.kinds.sort()).toEqual(["comment", "cycle", "issue", "project"]);
  });

  it("defaults to issues when no kind is specified", async () => {
    const adapter = makeAdapter();
    const records = await adapter.fetch({});
    expect(records.length).toBeGreaterThan(0);
    expect(records.every((r) => r.kind === "issue")).toBe(true);
  });

  it("filters by kind", async () => {
    const adapter = makeAdapter();
    const projects = await adapter.fetch({ kind: "project" });
    expect(projects).toHaveLength(1);
    expect(projects[0]?.kind).toBe("project");

    const comments = await adapter.fetch({ kind: "comment" });
    expect(comments.length).toBeGreaterThan(0);
    expect(comments.every((r) => r.kind === "comment")).toBe(true);
  });

  it("filters issues by assignee", async () => {
    const adapter = makeAdapter();
    const mine = await adapter.fetch({ kind: "issue", filters: { assignee: "user-1" } });
    expect(mine.every((r) => r.fields.assigneeId === "user-1")).toBe(true);
    expect(mine.length).toBeGreaterThan(0);
  });

  it("filters by free text over title/description", async () => {
    const adapter = makeAdapter();
    const results = await adapter.fetch({ kind: "issue", text: "patch reducer" });
    expect(results).toHaveLength(1);
    expect(results[0]?.fields.identifier).toBe("DINO-101");
  });

  it("filters by since", async () => {
    const adapter = makeAdapter();
    const all = await adapter.fetch({ kind: "issue" });
    const recent = await adapter.fetch({ kind: "issue", since: "2026-09-27T00:00:00.000Z" });
    expect(recent.length).toBeLessThan(all.length);
    expect(recent.every((r) => new Date(r.updatedAt).getTime() >= new Date("2026-09-27T00:00:00.000Z").getTime())).toBe(
      true,
    );
  });

  it("applies limit", async () => {
    const adapter = makeAdapter();
    const results = await adapter.fetch({ kind: "issue", limit: 2 });
    expect(results).toHaveLength(2);
  });

  it("get() resolves a single record by id across kinds", async () => {
    const adapter = makeAdapter();
    const issueRecord = await adapter.get("issue-101");
    expect(issueRecord?.kind).toBe("issue");

    const projectRecord = await adapter.get("project-poc");
    expect(projectRecord?.kind).toBe("project");

    const missing = await adapter.get("does-not-exist");
    expect(missing).toBeNull();
  });

  it("surfaces a clear failure instead of returning [] when the connection is unconfigured", async () => {
    const adapter = createLinearAdapter({
      credentialStore: createFixtureCredentialStore(),
      gatewayFactory: () => createFixtureGateway(),
    });
    await expect(adapter.fetch({ kind: "issue" })).rejects.toThrow(/not configured/i);
  });
});
