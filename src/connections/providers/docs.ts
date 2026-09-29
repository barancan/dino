import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { ProviderSpec } from "@/contracts";

/**
 * `docs` has no secret. Its settings are `{ root, allowlist[] }` and **neither has
 * a default** — the real target is a personal vault (journals, a CV, a credentials
 * file), and the safe failure is indexing nothing until the user explicitly picks
 * folders. `.min(1)` on both fields is that guarantee, not a formatting nicety.
 *
 * Every allowlisted folder must exist and resolve *inside* the root — checked here,
 * synchronously, as part of validation, so a path-traversal entry (`"../../etc"`,
 * or a symlink that escapes the root) is rejected before it is ever persisted.
 */
export const docsSettingsSchema = z
  .object({
    root: z.string().min(1, "the docs root is required — there is no default"),
    allowlist: z
      .array(z.string().min(1))
      .min(1, "the allowlist must name at least one folder — there is no default"),
  })
  .superRefine((value, ctx) => {
    const rootAbs = path.resolve(value.root);
    let rootStat: fs.Stats;
    try {
      rootStat = fs.statSync(rootAbs);
    } catch {
      ctx.addIssue({ code: "custom", path: ["root"], message: `docs root "${value.root}" does not exist` });
      return;
    }
    if (!rootStat.isDirectory()) {
      ctx.addIssue({ code: "custom", path: ["root"], message: `docs root "${value.root}" is not a directory` });
      return;
    }
    // Resolve entries against the root's REAL path, not its raw one — on macOS
    // `os.tmpdir()` (and other paths) live under a symlink (`/var` ->
    // `/private/var`), so resolving against `rootAbs` and comparing against
    // `realRoot` would flag every entry as an escape.
    const realRoot = fs.realpathSync(rootAbs);

    value.allowlist.forEach((entry, index) => {
      const abs = path.resolve(realRoot, entry);
      const rel = path.relative(realRoot, abs);
      if (rel.startsWith("..") || path.isAbsolute(rel)) {
        ctx.addIssue({
          code: "custom",
          path: ["allowlist", index],
          message: `"${entry}" resolves outside the docs root`,
        });
        return;
      }
      let stat: fs.Stats;
      try {
        stat = fs.statSync(abs);
      } catch {
        ctx.addIssue({
          code: "custom",
          path: ["allowlist", index],
          message: `"${entry}" does not exist under the docs root`,
        });
        return;
      }
      if (!stat.isDirectory()) {
        ctx.addIssue({
          code: "custom",
          path: ["allowlist", index],
          message: `"${entry}" is not a directory`,
        });
        return;
      }
      // Guard the symlink case: a folder that exists and stats fine inside the
      // root's directory listing, but whose real path escapes it.
      const realAbs = fs.realpathSync(abs);
      const realRel = path.relative(realRoot, realAbs);
      if (realRel.startsWith("..") || path.isAbsolute(realRel)) {
        ctx.addIssue({
          code: "custom",
          path: ["allowlist", index],
          message: `"${entry}" is a symlink that escapes the docs root`,
        });
      }
    });
  });

export type DocsSettings = z.infer<typeof docsSettingsSchema>;

function countMarkdownFiles(root: string, allowlist: readonly string[]): number {
  let count = 0;
  for (const entry of allowlist) {
    const dir = path.resolve(root, entry);
    const stack = [dir];
    while (stack.length > 0) {
      const current = stack.pop();
      if (!current) continue;
      let items: fs.Dirent[];
      try {
        items = fs.readdirSync(current, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const item of items) {
        const full = path.join(current, item.name);
        if (item.isDirectory()) stack.push(full);
        else if (item.isFile() && /\.mdx?$/i.test(item.name)) count += 1;
      }
    }
  }
  return count;
}

/**
 * No secret and no network — the "cheap real call" here is a filesystem probe:
 * re-validate the settings (folders can be moved/deleted after being configured)
 * and count what would actually be indexed.
 */
export const docsProvider: ProviderSpec = {
  id: "docs",
  label: "Documents",
  models: [],
  defaultModel: "",
  settingsSchema: docsSettingsSchema,
  async test(_secret, settings) {
    const parsed = docsSettingsSchema.safeParse(settings);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return {
        ok: false,
        detail: issue ? `${issue.path.join(".") || "settings"}: ${issue.message}` : "docs settings are invalid",
      };
    }
    const count = countMarkdownFiles(parsed.data.root, parsed.data.allowlist);
    return {
      ok: true,
      detail: `root and ${parsed.data.allowlist.length} allowlisted folder(s) valid — ${count} markdown file(s) found.`,
    };
  },
};
