import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Directory names only, never file contents — for the settings UI's folder
 * picker (`FolderPicker`, agent C). This runs *before* an allowlist exists
 * (it's how the user builds one), so it isn't gated by `resolveAllowedFolders`
 * — but it applies the same symlink-escape guard while walking, so a listing
 * never leaks the name of a directory that lives outside `root`.
 */
export async function listFolders(root: string): Promise<string[]> {
  let realRoot: string;
  try {
    realRoot = await fs.realpath(root);
  } catch {
    return [];
  }

  const out: string[] = [];

  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;

      const full = path.join(dir, entry.name);
      let real: string;
      try {
        real = await fs.realpath(full);
      } catch {
        continue;
      }
      const relative = path.relative(realRoot, real);
      if (relative.startsWith("..") || path.isAbsolute(relative)) continue;

      let stat;
      try {
        stat = await fs.stat(real);
      } catch {
        continue;
      }
      if (!stat.isDirectory()) continue;

      out.push(relative.split(path.sep).join("/"));
      await walk(full);
    }
  }

  await walk(realRoot);
  return out.sort();
}
