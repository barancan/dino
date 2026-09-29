import { promises as fs } from "node:fs";
import path from "node:path";
import { resolveAllowedFolders } from "./allowlist";
import { parseMarkdownFile } from "./frontmatter";
import type { DocsSettings, ParsedDocument } from "./types";

const MARKDOWN_EXTENSIONS = new Set([".md", ".markdown"]);

/**
 * Walks one already-validated, root-contained folder. Re-checks every entry
 * discovered along the way — a symlink can live *inside* an allowlisted
 * folder and point outside `root` even though the folder itself was clean.
 * An entry that escapes, or that can't be read, is skipped rather than
 * aborting the whole walk: one bad subfolder must not silently blank out an
 * otherwise-valid corpus.
 */
async function walk(dir: string, root: string, out: string[]): Promise<void> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);

    let real: string;
    try {
      real = await fs.realpath(full);
    } catch {
      continue;
    }
    const relative = path.relative(root, real);
    if (relative.startsWith("..") || path.isAbsolute(relative)) continue;

    let stat;
    try {
      stat = await fs.stat(real);
    } catch {
      continue;
    }

    if (stat.isDirectory()) {
      await walk(full, root, out);
    } else if (stat.isFile() && MARKDOWN_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      out.push(real);
    }
  }
}

/**
 * Builds the indexable corpus from the docs connection's settings. Returns
 * `[]` — not an error — when the allowlist is unconfigured or empty; that is
 * the intended, spec-mandated safe state, not a failure being papered over.
 * See `Docs/packs.md` for the reasoning and how this differs from an actual
 * adapter failure.
 */
export async function buildCorpus(settings: DocsSettings | null | undefined): Promise<ParsedDocument[]> {
  if (!settings) return [];
  const { folders } = await resolveAllowedFolders(settings);
  if (folders.length === 0) return [];

  const root = await fs.realpath(settings.root);
  const files: string[] = [];
  for (const folder of folders) {
    await walk(folder, root, files);
  }

  const unique = [...new Set(files)];
  return Promise.all(unique.map((file) => parseMarkdownFile(file, root)));
}
