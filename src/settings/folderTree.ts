import type { FolderNode } from "@/ui/settings/FolderPicker";

/**
 * `GET /api/packs/docs/folders` (agent E, `listFolders`) returns a flat,
 * sorted list of every directory under `root`, as `/`-joined paths relative
 * to `root` (e.g. `"product"`, `"product/specs"`) — never an absolute path,
 * and never anything outside `root` (that package applies its own
 * symlink-escape guard while walking). `FolderPicker` (agent C) wants a
 * nested `FolderNode[]` tree instead. This is the only place that shape
 * conversion happens, and it trusts nothing beyond what the API already
 * returned: it cannot introduce a path the server didn't offer.
 */
export function buildFolderTree(relativePaths: readonly string[]): FolderNode[] {
  interface Building {
    path: string;
    name: string;
    children: Map<string, Building>;
  }

  const roots = new Map<string, Building>();

  for (const raw of [...relativePaths].sort()) {
    const segments = raw.split("/").filter((s) => s.length > 0);
    if (segments.length === 0) continue;

    let level = roots;
    let parentPath = "";
    for (const segment of segments) {
      const path = parentPath ? `${parentPath}/${segment}` : segment;
      let node = level.get(segment);
      if (!node) {
        node = { path, name: segment, children: new Map() };
        level.set(segment, node);
      }
      level = node.children;
      parentPath = path;
    }
  }

  const toNode = (b: Building): FolderNode => ({
    path: b.path,
    name: b.name,
    children: b.children.size > 0 ? Array.from(b.children.values()).map(toNode) : undefined,
  });

  return Array.from(roots.values()).map(toNode);
}
