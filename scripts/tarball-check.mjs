#!/usr/bin/env node
/**
 * Tests what a STRANGER receives from `npm install @dino/*` — not what the workspace sees.
 *
 * Inside the workspace every package's `exports` points at TypeScript SOURCE, so all of
 * `pnpm -r test`, the README compile test and `examples/pantry` itself exercise `src/`.
 * The tarball ships `dist/` (`publishConfig.exports`), its own `.d.ts`, real version
 * ranges in place of `workspace:*`, and `"browser": null` as npm serves it. None of that
 * is exercised by anything else in this repo. This script:
 *
 *   1. builds and `pnpm pack`s the three packages into a scratch directory,
 *   2. copies `examples/pantry` there as a standalone project — `file:` deps on the
 *      tarballs, a stranger's `next.config.ts` (NO `transpilePackages`, NO
 *      `turbopack.root`), and `.env.local` deliberately NOT copied so every live test
 *      self-skips and no key leaves the repo,
 *   3. runs, against `dist/`: `pnpm install`, `tsc --noEmit` (the shipped `.d.ts` under
 *      strict TS), `vitest run` (the offline suite, including the turn integration
 *      test), `next build`, and the browser guard (`scripts/guard.mjs`).
 *
 * Why the `@dino/core` override: `@dino/react`'s tarball depends on `@dino/core@0.1.0`
 * FROM THE REGISTRY (pnpm rewrites `workspace:*` at pack time). Until core is published
 * that resolves to a 404 — which is also why the three must be published together, core
 * first. The override points the transitive dependency at the local tarball; a real
 * registry rehearsal (Verdaccio) is the step beyond this script.
 *
 * Exit code is the first failing step's. On failure the scratch directory is kept and
 * its path printed; on success it is removed unless `--keep` is passed.
 *
 *   pnpm check:tarball            # from the repo root
 *   pnpm check:tarball -- --keep  # inspect the consumer afterwards
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const keep = process.argv.includes("--keep");
const PACKAGES = ["core", "react", "eval"];
const NEVER_COPY = new Set(["node_modules", ".next", ".env.local", "tsconfig.tsbuildinfo", "AGENTS.md", "CLAUDE.md"]);

function run(label, cmd, args, cwd, env = {}) {
  process.stdout.write(`\n▸ ${label}\n`);
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
  if (r.status !== 0) {
    console.error(`\n✗ ${label} failed (exit ${r.status}).`);
    if (scratch) console.error(`  consumer kept for inspection: ${scratch}`);
    process.exit(r.status ?? 1);
  }
}

let scratch = null;

// 1. build + pack
run("build packages", "pnpm", ["-r", "--filter", "./packages/*", "build"], root);
scratch = mkdtempSync(path.join(tmpdir(), "dino-tarball-check-"));
const tarballs = path.join(scratch, "tarballs");
for (const p of PACKAGES) {
  run(`pack @dino/${p}`, "pnpm", ["pack", "--pack-destination", tarballs], path.join(root, "packages", p));
}
const tgz = (p) => {
  const version = JSON.parse(readFileSync(path.join(root, "packages", p, "package.json"), "utf8")).version;
  const file = path.join(tarballs, `dino-${p}-${version}.tgz`);
  if (!existsSync(file)) throw new Error(`expected tarball missing: ${file}`);
  return file;
};

// 2. a standalone copy of the example, as a stranger would have it
const consumer = path.join(scratch, "consumer");
cpSync(path.join(root, "examples", "pantry"), consumer, {
  recursive: true,
  filter: (src) => !NEVER_COPY.has(path.basename(src)),
});
if (existsSync(path.join(consumer, ".env.local"))) throw new Error(".env.local must never reach the consumer");
cpSync(path.join(root, "tsconfig.base.json"), path.join(consumer, "tsconfig.base.json"));

const pkgPath = path.join(consumer, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
pkg.name = "pantry-tarball-consumer";
pkg.private = true;
delete pkg.pnpm; // pnpm 12 ignores this field anyway; settings live in pnpm-workspace.yaml
for (const section of ["dependencies", "devDependencies"]) {
  for (const name of Object.keys(pkg[section] ?? {})) {
    if (name.startsWith("@dino/")) pkg[section][name] = `file:${tgz(name.slice("@dino/".length))}`;
  }
}
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

const tsconfigPath = path.join(consumer, "tsconfig.json");
const tsconfig = JSON.parse(readFileSync(tsconfigPath, "utf8"));
tsconfig.extends = "./tsconfig.base.json";
writeFileSync(tsconfigPath, JSON.stringify(tsconfig, null, 2) + "\n");

// The transitive @dino/core (see header). A settings-only pnpm-workspace.yaml is valid.
writeFileSync(path.join(consumer, "pnpm-workspace.yaml"), `overrides:\n  "@dino/core": "file:${tgz("core")}"\n`);

// A stranger's Next config: no transpilePackages, no turbopack.root.
writeFileSync(
  path.join(consumer, "next.config.ts"),
  'import type { NextConfig } from "next";\n\nconst nextConfig: NextConfig = {\n  typescript: { ignoreBuildErrors: false },\n};\n\nexport default nextConfig;\n',
);

// 3. the battery, all against dist/
run("install from tarballs", "pnpm", ["install"], consumer);
run("typecheck against the shipped .d.ts", "pnpm", ["exec", "tsc", "--noEmit"], consumer);
run("offline tests against dist JS (live tests self-skip: no key)", "pnpm", ["exec", "vitest", "run"], consumer, { DINO_LIVE: "" });
run("next build with a stranger's config", "pnpm", ["exec", "next", "build"], consumer);
rmSync(path.join(consumer, ".next"), { recursive: true, force: true });
run("browser guard against the tarball's \"browser\": null", "node", ["scripts/guard.mjs"], consumer);

console.log(`\n✓ tarball check passed: @dino/{${PACKAGES.join(",")}} work as a stranger would install them.`);
if (keep) console.log(`  consumer kept: ${consumer}`);
else rmSync(scratch, { recursive: true, force: true });
