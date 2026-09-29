import { describe, expect, it } from "vitest";
import { checkGrounding, sampleGroundedSurface, sampleUngroundedSurface } from "./grounding";

describe("checkGrounding (spec item 5)", () => {
  it("passes a surface where every data leaf has a SourceRef", () => {
    const report = checkGrounding(sampleGroundedSurface());
    expect(report.pass).toBe(true);
    expect(report.unsourced).toEqual([]);
  });

  it("fails a surface with one ungrounded leaf, and names the exact path", () => {
    const report = checkGrounding(sampleUngroundedSurface());
    expect(report.pass).toBe(false);
    expect(report.unsourced).toEqual(["/issue/priority"]);
  });
});
