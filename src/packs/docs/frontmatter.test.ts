import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseMarkdownFile } from "./frontmatter";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VAULT = path.join(HERE, "fixtures", "vault");

describe("parseMarkdownFile", () => {
  it("prefers the frontmatter title over a heading", async () => {
    const doc = await parseMarkdownFile(path.join(VAULT, "Notes", "plan.md"), VAULT);
    expect(doc.title).toBe("dino launch plan");
    expect(doc.id).toBe("Notes/plan.md");
  });

  it("falls back to the first heading when there is no frontmatter title", async () => {
    const doc = await parseMarkdownFile(path.join(VAULT, "Notes", "sub", "detail.md"), VAULT);
    expect(doc.title).toBe("Allowlist boundary detail");
  });

  it("extracts wikilink targets, stripping aliases and section anchors", async () => {
    const doc = await parseMarkdownFile(path.join(VAULT, "Notes", "plan.md"), VAULT);
    expect(doc.wikilinks.sort()).toEqual(["roadmap", "sub/detail"]);
  });

  it("prefers a frontmatter date over the file's mtime for updatedAt", async () => {
    const doc = await parseMarkdownFile(path.join(VAULT, "Journal", "2026-09-29.md"), VAULT);
    expect(doc.updatedAt).toBe(new Date("2026-09-29").toISOString());
  });

  it("strips frontmatter out of the body", async () => {
    const doc = await parseMarkdownFile(path.join(VAULT, "Notes", "plan.md"), VAULT);
    expect(doc.body).not.toContain("title: dino launch plan");
  });
});
