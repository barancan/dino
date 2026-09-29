import { describe, expect, it } from "vitest";
import { computeLinearAttention } from "./attentionService";
import { createFixtureGateway } from "./testSupport/fixtureGateway";
import { createFixtureCredentialStore } from "./testSupport/fixtureCredentialStore";

describe("computeLinearAttention", () => {
  it("resolves the viewer from the gateway and ranks the fixture corpus", async () => {
    const items = await computeLinearAttention(
      {
        credentialStore: createFixtureCredentialStore({ linear: { secret: "fixture-key" } }),
        gatewayFactory: () => createFixtureGateway(),
      },
      { now: "2026-09-29T12:00:00.000Z" },
    );
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.rules.length >= 1)).toBe(true);
    // Sorted descending by rank.
    for (let i = 1; i < items.length; i++) {
      expect(items[i - 1]!.rank).toBeGreaterThanOrEqual(items[i]!.rank);
    }
  });

  it("throws rather than returning [] when unconfigured", async () => {
    await expect(
      computeLinearAttention({
        credentialStore: createFixtureCredentialStore(),
        gatewayFactory: () => createFixtureGateway(),
      }),
    ).rejects.toThrow(/not configured/i);
  });
});
