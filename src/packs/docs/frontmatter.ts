import { promises as fs } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import type { ParsedDocument } from "./types";

const HEADING_PATTERN = /^#{1,6}\s+(.+)$/gm;
/** `[[Target]]`, `[[Target#section]]`, `[[Target|Alias]]` — the target is
 * always what we index. */
const WIKILINK_PATTERN = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;

function extractHeadings(body: string): string[] {
  return [...body.matchAll(HEADING_PATTERN)].map((m) => (m[1] ?? "").trim()).filter(Boolean);
}

function extractWikilinks(body: string): string[] {
  const links = new Set<string>();
  for (const m of body.matchAll(WIKILINK_PATTERN)) {
    const target = m[1]?.trim();
    if (target) links.add(target);
  }
  return [...links];
}

function deriveTitle(frontmatterTitle: unknown, headings: string[], filePath: string): string {
  if (typeof frontmatterTitle === "string" && frontmatterTitle.trim()) return frontmatterTitle.trim();
  if (headings[0]) return headings[0];
  return path.basename(filePath, path.extname(filePath));
}

function deriveUpdatedAt(frontmatter: Record<string, unknown>, mtime: Date): string {
  const candidate = frontmatter.updated ?? frontmatter.date;
  if (typeof candidate === "string" && !Number.isNaN(Date.parse(candidate))) {
    return new Date(candidate).toISOString();
  }
  if (candidate instanceof Date && !Number.isNaN(candidate.getTime())) {
    return candidate.toISOString();
  }
  return mtime.toISOString();
}

/** Parses one markdown file already known to be inside an allowlisted
 * folder. Callers (corpus.ts) are responsible for the allowlist boundary —
 * this function trusts the path it's given. */
export async function parseMarkdownFile(absolutePath: string, root: string): Promise<ParsedDocument> {
  const raw = await fs.readFile(absolutePath, "utf8");
  const parsed = matter(raw);
  const frontmatter = (parsed.data ?? {}) as Record<string, unknown>;
  const headings = extractHeadings(parsed.content);
  const wikilinks = extractWikilinks(parsed.content);
  const stat = await fs.stat(absolutePath);

  return {
    id: path.relative(root, absolutePath).split(path.sep).join("/"),
    absolutePath,
    title: deriveTitle(frontmatter.title, headings, absolutePath),
    headings,
    wikilinks,
    body: parsed.content,
    frontmatter,
    updatedAt: deriveUpdatedAt(frontmatter, stat.mtime),
  };
}
