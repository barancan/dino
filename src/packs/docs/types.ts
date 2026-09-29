/**
 * The `docs` connection's settings, per `src/contracts/credentials.ts`:
 * `ConnectionStatus.settings` for id `"docs"` is `{ root, allowlist }`.
 * Neither field has a default — see allowlist.ts.
 */
export interface DocsSettings {
  root: string;
  allowlist: string[];
}

export interface ParsedDocument {
  /** Stable id: the file's path relative to `root`, forward-slashed. */
  id: string;
  absolutePath: string;
  title: string;
  headings: string[];
  wikilinks: string[];
  /** Markdown body with frontmatter stripped. */
  body: string;
  frontmatter: Record<string, unknown>;
  updatedAt: string;
}
