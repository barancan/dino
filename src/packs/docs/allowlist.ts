import { promises as fs } from "node:fs";
import path from "node:path";
import type { DocsSettings } from "./types";

export interface RejectedEntry {
  entry: string;
  reason: string;
}

export interface AllowlistResolution {
  /** Absolute, symlink-resolved, root-contained folders — safe to walk. */
  folders: string[];
  /** Entries that did not pass validation, and why. Exposed so a bad config
   *  is visible (e.g. to a future settings UI) rather than silently eaten —
   *  but note `fetch()` still indexes nothing on a partially-bad config; see
   *  `Docs/packs.md`. */
  rejected: RejectedEntry[];
}

const EMPTY: AllowlistResolution = { folders: [], rejected: [] };

/**
 * THE ALLOWLIST IS A BOUNDARY, NOT A HINT.
 *
 * No default root, no default allowlist, no "if empty, index everything".
 * An unconfigured or empty allowlist resolves to zero folders — full stop,
 * before any filesystem call that could touch the corpus root. The target
 * corpus is a personal vault containing a credentials file; the only safe
 * failure mode is indexing nothing.
 *
 * Every entry is checked twice: once lexically (rejecting `..` segments and
 * absolute paths outright) and once physically, by resolving symlinks with
 * `fs.realpath` and confirming the result still resolves inside `root`. The
 * lexical check alone is not enough — a folder can look like a harmless
 * subfolder name and still be a symlink pointing anywhere on disk.
 */
export async function resolveAllowedFolders(
  settings: DocsSettings | null | undefined,
): Promise<AllowlistResolution> {
  if (!settings) return EMPTY;
  if (!settings.root || settings.root.trim() === "") return EMPTY;
  if (!Array.isArray(settings.allowlist) || settings.allowlist.length === 0) return EMPTY;

  let realRoot: string;
  try {
    realRoot = await fs.realpath(settings.root);
  } catch {
    return {
      folders: [],
      rejected: settings.allowlist.map((entry) => ({
        entry,
        reason: "configured root does not exist or is not reachable",
      })),
    };
  }

  const rejected: RejectedEntry[] = [];
  const folders: string[] = [];

  for (const entry of settings.allowlist) {
    if (!entry || entry.trim() === "") {
      rejected.push({ entry, reason: "empty entry" });
      continue;
    }
    if (path.isAbsolute(entry)) {
      rejected.push({ entry, reason: "must be relative to root, not absolute" });
      continue;
    }
    if (entry.split(/[\\/]+/).includes("..")) {
      rejected.push({ entry, reason: "traversal ('..') is not allowed" });
      continue;
    }

    const candidate = path.resolve(realRoot, entry);
    let real: string;
    try {
      real = await fs.realpath(candidate);
    } catch {
      rejected.push({ entry, reason: "does not exist" });
      continue;
    }

    const relative = path.relative(realRoot, real);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      rejected.push({ entry, reason: "resolves outside root (symlink escape)" });
      continue;
    }

    let stat;
    try {
      stat = await fs.stat(real);
    } catch {
      rejected.push({ entry, reason: "does not exist" });
      continue;
    }
    if (!stat.isDirectory()) {
      rejected.push({ entry, reason: "not a directory" });
      continue;
    }

    folders.push(real);
  }

  return { folders, rejected };
}
