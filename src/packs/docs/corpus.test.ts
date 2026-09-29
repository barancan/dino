import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCorpus } from "./corpus";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VAULT = path.join(HERE, "fixtures", "vault");

describe("buildCorpus", () => {
  it("yields zero records for an unconfigured docs connection", async () => {
    const docs = await buildCorpus(null);
    expect(docs).toEqual([]);
  });

  it("yields zero records for an empty allowlist", async () => {
    const docs = await buildCorpus({ root: VAULT, allowlist: [] });
    expect(docs).toEqual([]);
  });

  it("indexes only the allowlisted folder — Private and Journal are never touched", async () => {
    const docs = await buildCorpus({ root: VAULT, allowlist: ["Notes"] });
    const ids = docs.map((d) => d.id).sort();
    expect(ids).toEqual(["Notes/plan.md", "Notes/sub/detail.md"]);
    expect(docs.some((d) => d.body.includes("do-not-index-this"))).toBe(false);
  });

  it("indexes nested subfolders of an allowlisted folder", async () => {
    const docs = await buildCorpus({ root: VAULT, allowlist: ["Notes"] });
    expect(docs.some((d) => d.id === "Notes/sub/detail.md")).toBe(true);
  });

  it("never follows a symlink that escapes the root, even mid-walk", async () => {
    const docs = await buildCorpus({ root: VAULT, allowlist: ["Escape"] });
    expect(docs).toEqual([]);
  });

  it("indexes multiple allowlisted folders and nothing else", async () => {
    const docs = await buildCorpus({ root: VAULT, allowlist: ["Notes", "Journal"] });
    const ids = docs.map((d) => d.id).sort();
    expect(ids).toEqual(["Journal/2026-09-29.md", "Notes/plan.md", "Notes/sub/detail.md"]);
  });

  it("parses frontmatter, headings and wikilinks", async () => {
    const docs = await buildCorpus({ root: VAULT, allowlist: ["Notes"] });
    const plan = docs.find((d) => d.id === "Notes/plan.md");
    expect(plan?.title).toBe("dino launch plan");
    expect(plan?.headings).toContain("Wave 1 status");
    expect(plan?.wikilinks.sort()).toEqual(["roadmap", "sub/detail"]);
    expect(plan?.frontmatter.tags).toEqual(["dino", "poc"]);
  });

  it("only allowlisting Private reaches the sensitive fixture — proving the boundary is precise, not accidentally broad", async () => {
    const docs = await buildCorpus({ root: VAULT, allowlist: ["Private"] });
    expect(docs.map((d) => d.id)).toEqual(["Private/credentials.md"]);
  });
});
