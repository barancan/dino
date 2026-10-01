import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * M4, `Docs/06-runtime-design.md`'s M4 row, "Done when" Level 1d:
 * `styles.css` and `theme.css` TOGETHER define every token the classes
 * consume — no `var(--dino-x)` referencing an undefined variable. Asserted
 * by parsing both files directly (no bundler, no browser, and NOT through
 * a CSS-aware import — Vitest's default `css: false` mocks `.css` module
 * imports, raw-query suffix included, to an empty string) so it holds
 * regardless of which file a given class rule happens to live in.
 *
 * Resolved via `node:url`'s `fileURLToPath`, not the global `URL`
 * constructor directly: Vitest's `environment: "jsdom"` replaces the
 * global `URL` with jsdom's own, which resolves `import.meta.url`
 * relative paths incorrectly (drops the real filesystem root). The
 * `node:url` module's own implementation isn't affected by that override.
 */
const here = dirname(fileURLToPath(import.meta.url));
const theme = readFileSync(join(here, "theme.css"), "utf8");
const styles = readFileSync(join(here, "styles.css"), "utf8");

describe("theme.css + styles.css — no undefined --dino-* custom property", () => {
  it("every var(--dino-*) reference used by either file is defined by one of them", () => {
    const combined = `${theme}\n${styles}`;

    const defined = new Set<string>();
    for (const m of combined.matchAll(/(--dino-[a-z0-9-]+)\s*:/g)) defined.add(m[1]!);

    const used = new Set<string>();
    for (const m of combined.matchAll(/var\((--dino-[a-z0-9-]+)/g)) used.add(m[1]!);

    expect(defined.size).toBeGreaterThan(0);
    expect(used.size).toBeGreaterThan(0);

    const undefinedVars = [...used].filter((name) => !defined.has(name));
    expect(undefinedVars).toEqual([]);
  });

  it("styles.css is @import-ed by theme.css, as the first rule in the file", () => {
    const firstRuleMatch = theme.match(/\/\*[\s\S]*?\*\/\s*(@import\s+"\.\/styles\.css";)/);
    expect(firstRuleMatch, 'expected theme.css\'s first non-comment rule to be @import "./styles.css";').toBeTruthy();
  });
});
