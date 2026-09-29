import { describe, expect, it } from "vitest";
import { Bm25Index } from "./bm25";

const DOCS = [
  { id: "a", title: "Allowlist boundary", headings: ["Why it matters"], body: "The allowlist is a boundary, not a hint. Nothing outside it is indexed." },
  { id: "b", title: "Attention rules", headings: ["Deterministic staleness"], body: "Staleness is computed, never inferred by a model." },
  { id: "c", title: "Unrelated recipe", headings: ["Ingredients"], body: "Flour, water, salt, and time." },
];

describe("Bm25Index", () => {
  it("ranks a document matching the query above unrelated ones", () => {
    const index = new Bm25Index(DOCS);
    const hits = index.search("allowlist boundary");
    expect(hits[0]?.id).toBe("a");
    expect(hits.some((h) => h.id === "c")).toBe(false);
  });

  it("weights title matches above body-only matches", () => {
    const docs = [
      { id: "title-match", title: "staleness", headings: [], body: "nothing else relevant here at all" },
      { id: "body-match", title: "unrelated", headings: [], body: "a single mention of staleness buried in body text" },
    ];
    const index = new Bm25Index(docs);
    const hits = index.search("staleness");
    expect(hits[0]?.id).toBe("title-match");
  });

  it("returns no hits for a query with no matching terms", () => {
    const index = new Bm25Index(DOCS);
    expect(index.search("xylophone")).toEqual([]);
  });

  it("respects the limit", () => {
    const index = new Bm25Index(DOCS);
    const hits = index.search("staleness computed model allowlist boundary hint recipe", 1);
    expect(hits).toHaveLength(1);
  });

  it("is empty-query safe", () => {
    const index = new Bm25Index(DOCS);
    expect(index.search("")).toEqual([]);
  });
});
