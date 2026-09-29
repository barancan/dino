import { describe, expect, it } from "vitest";
import { isIntentFailure } from "@/contracts/intent";
import { DEGRADATION_CASES, runAllDegradationCases, runDegradationCase } from "./degradation";

describe("degradation harness (spec item 6)", () => {
  it("never hangs and always resolves to a visible IntentFailure, for every forced failure mode", async () => {
    const results = await runAllDegradationCases();
    expect(results).toHaveLength(DEGRADATION_CASES.length);
    for (const r of results) {
      expect(r.hung).toBe(false);
      expect(r.visiblyDegraded).toBe(true);
      expect(isIntentFailure(r.outcome)).toBe(true);
    }
  });

  it("maps the 429 case to rate_limited, never a silent default intent", async () => {
    const result = await runDegradationCase(DEGRADATION_CASES[0]!);
    if (isIntentFailure(result.outcome)) {
      expect(result.outcome.reason).toBe("rate_limited");
    } else {
      throw new Error("expected an IntentFailure");
    }
  });

  it("maps the timeout case to timeout", async () => {
    const result = await runDegradationCase(DEGRADATION_CASES[1]!);
    if (isIntentFailure(result.outcome)) {
      expect(result.outcome.reason).toBe("timeout");
    } else {
      throw new Error("expected an IntentFailure");
    }
  });
});
