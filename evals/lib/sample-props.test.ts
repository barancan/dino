import { describe, expect, it } from "vitest";
import { catalog } from "@/ui";
import { samplePropsFor } from "./sample-props";

describe("SAMPLE_PROPS", () => {
  it("has a registered, schema-valid sample for every catalog type", () => {
    for (const spec of catalog.list()) {
      const props = samplePropsFor(spec.type);
      const result = spec.propsSchema.safeParse(props);
      expect(result.success, `${spec.type}: ${!result.success ? result.error.message : ""}`).toBe(true);
    }
  });
});
