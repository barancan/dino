import { describe, expect, it } from "vitest";
import { evalResolverDegradation, expectedReason, isIntentFailure } from "./degradation";

describe("evalResolverDegradation", () => {
  it("forces 429, a hung request, and a malformed body — each returns a typed IntentFailure, never throws", async () => {
    const results = await evalResolverDegradation();
    expect(results).toHaveLength(3);
    for (const r of results) {
      expect(r.threw, `${r.mode} should never throw out of resolveIntent`).toBe(false);
      expect(isIntentFailure(r.outcome), `${r.mode} should be a typed failure`).toBe(true);
      if (isIntentFailure(r.outcome)) {
        expect(r.outcome.reason).toBe(expectedReason(r.mode));
      }
    }
  }, 10_000);

  it("429 maps to rate_limited", async () => {
    const [rateLimited] = await evalResolverDegradation();
    expect(rateLimited!.mode).toBe("rate_limited");
    if (isIntentFailure(rateLimited!.outcome)) expect(rateLimited!.outcome.reason).toBe("rate_limited");
  });

  it("a hung connection under a short timeout maps to timeout, not a hang", async () => {
    const results = await evalResolverDegradation();
    const timeout = results.find((r) => r.mode === "timeout")!;
    if (isIntentFailure(timeout.outcome)) expect(timeout.outcome.reason).toBe("timeout");
  });

  it("a malformed 2xx body maps to invalid_response, never silently accepted", async () => {
    const results = await evalResolverDegradation();
    const malformed = results.find((r) => r.mode === "malformed")!;
    if (isIntentFailure(malformed.outcome)) expect(malformed.outcome.reason).toBe("invalid_response");
  });
});
