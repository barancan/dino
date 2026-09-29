import { describe, expect, it } from "vitest";
import type { DataRecord } from "@/contracts/pack";
import { proseToolInputSchema, proseToolJsonSchema, toProseOutcome } from "./proseSchema";

function record(id: string, packId = "linear"): DataRecord {
  return {
    id,
    packId,
    kind: "issue",
    title: `Issue ${id}`,
    updatedAt: "2026-09-01T00:00:00Z",
    fields: {},
    source: { packId, recordId: id, label: `Issue ${id}` },
  };
}

describe("proseToolJsonSchema", () => {
  it("is strict: additionalProperties:false and every property required, including nested sources", () => {
    function walk(node: unknown): void {
      if (Array.isArray(node)) return node.forEach(walk);
      if (node === null || typeof node !== "object") return;
      const obj = node as Record<string, unknown>;
      if (obj.type === "object" && obj.properties) {
        expect(obj.additionalProperties).toBe(false);
        expect(obj.required).toEqual(Object.keys(obj.properties as object));
      }
      Object.values(obj).forEach(walk);
    }
    walk(proseToolJsonSchema);
  });

  it("requires sources as an array (never optional) — an honest 'no citations' is an empty array, not an absent field", () => {
    expect(proseToolInputSchema.safeParse({ text: "hi" }).success).toBe(false);
    expect(proseToolInputSchema.safeParse({ text: "hi", sources: [] }).success).toBe(true);
  });
});

describe("toProseOutcome", () => {
  const records = [record("r1"), record("r2", "docs")];

  it("passes through a citation that matches a real record exactly (packId AND recordId)", () => {
    const outcome = toProseOutcome(
      { text: "Issue r1 is stale.", sources: [{ packId: "linear", recordId: "r1", label: "Issue r1", href: null }] },
      records,
    );
    expect(outcome).toEqual({ text: "Issue r1 is stale.", sources: [{ packId: "linear", recordId: "r1", label: "Issue r1" }] });
  });

  it("drops a citation whose recordId doesn't exist, even if the packId does — never a hallucinated record", () => {
    const outcome = toProseOutcome(
      { text: "x", sources: [{ packId: "linear", recordId: "made-up", label: "Fabricated", href: null }] },
      records,
    );
    expect(outcome.sources).toEqual([]);
  });

  it("drops a citation whose packId doesn't match the record's real pack, even if the recordId string matches one elsewhere", () => {
    // r1 is a "linear" record; claiming it as "docs" must not pass.
    const outcome = toProseOutcome(
      { text: "x", sources: [{ packId: "docs", recordId: "r1", label: "Wrong pack", href: null }] },
      records,
    );
    expect(outcome.sources).toEqual([]);
  });

  it("drops exactly the fabricated citation among several, keeping the real ones — per-citation, not per-answer", () => {
    const outcome = toProseOutcome(
      {
        text: "x",
        sources: [
          { packId: "linear", recordId: "r1", label: "Real one", href: null },
          { packId: "linear", recordId: "fabricated", label: "Fake", href: null },
          { packId: "docs", recordId: "r2", label: "Also real", href: "file:///vault/r2.md" },
        ],
      },
      records,
    );
    expect(outcome.sources).toEqual([
      { packId: "linear", recordId: "r1", label: "Real one" },
      { packId: "docs", recordId: "r2", label: "Also real", href: "file:///vault/r2.md" },
    ]);
  });

  it("throws on a malformed tool call rather than returning a best-effort guess", () => {
    expect(() => toProseOutcome({ text: "" }, records)).toThrow();
    expect(() => toProseOutcome({ notText: "x", sources: [] }, records)).toThrow();
  });
});
