import { describe, expect, it } from "vitest";
import { z } from "zod";
import { toStrictJsonSchema } from "./jsonSchema";

describe("toStrictJsonSchema", () => {
  it("strips minItems and minimum, which strict tools reject", () => {
    const schema = z.object({ tags: z.array(z.string()).min(1), count: z.number().nonnegative() });
    const json = toStrictJsonSchema(schema);
    const str = JSON.stringify(json);
    expect(str).not.toContain("minItems");
    expect(str).not.toContain("minimum");
  });

  it("forces additionalProperties:false on object nodes that don't declare it", () => {
    const schema = z.object({ a: z.object({ b: z.string() }) });
    const json = toStrictJsonSchema(schema) as { additionalProperties?: boolean; properties: { a: { additionalProperties?: boolean } } };
    expect(json.additionalProperties).toBe(false);
    expect(json.properties.a.additionalProperties).toBe(false);
  });
});
