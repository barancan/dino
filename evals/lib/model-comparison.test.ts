import { describe, expect, it } from "vitest";
import { NotImplementedError, planComparison, runComparison } from "./model-comparison";

describe("model-comparison (spec item 7, blocked on F)", () => {
  it("plans against the real, server-curated model allowlist", () => {
    const plan = planComparison();
    expect(plan.models.length).toBeGreaterThan(0);
    expect(plan.taskCount).toBeGreaterThan(0);
  });

  it("throws NotImplementedError rather than fabricating comparison rows", async () => {
    await expect(runComparison()).rejects.toBeInstanceOf(NotImplementedError);
  });
});
