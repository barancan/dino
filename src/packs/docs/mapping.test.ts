import { describe, expect, it } from "vitest";
import { documentToRecord } from "./mapping";
import type { ParsedDocument } from "./types";

describe("docs mapping", () => {
  it("maps a ParsedDocument to a DataRecord with a resolvable source path, not a fake link", () => {
    const doc: ParsedDocument = {
      id: "Notes/plan.md",
      absolutePath: "/vault/Notes/plan.md",
      title: "dino launch plan",
      headings: ["Wave 1 status"],
      wikilinks: ["roadmap"],
      body: "full body text here",
      frontmatter: { tags: ["dino"] },
      updatedAt: "2026-09-28T00:00:00.000Z",
    };

    const record = documentToRecord(doc);
    expect(record.id).toBe("Notes/plan.md");
    expect(record.packId).toBe("docs");
    expect(record.kind).toBe("document");
    expect(record.title).toBe("dino launch plan");
    expect(record.source).toEqual({
      packId: "docs",
      recordId: "Notes/plan.md",
      label: "dino launch plan",
      href: "/vault/Notes/plan.md",
    });
    expect(record.fields.headings).toEqual(["Wave 1 status"]);
    expect(record.fields.wikilinks).toEqual(["roadmap"]);
  });

  it("truncates a long body into a bounded excerpt", () => {
    const doc: ParsedDocument = {
      id: "a.md",
      absolutePath: "/vault/a.md",
      title: "a",
      headings: [],
      wikilinks: [],
      body: "x".repeat(1000),
      frontmatter: {},
      updatedAt: "2026-09-28T00:00:00.000Z",
    };
    const record = documentToRecord(doc);
    expect((record.fields.excerpt as string).length).toBeLessThanOrEqual(240);
  });
});
