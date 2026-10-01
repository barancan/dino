#!/usr/bin/env node
/**
 * The browser guard, as a runnable check rather than a manual probe (M4,
 * `Docs/06-runtime-design.md`'s M4 row: "browser-guard build test").
 *
 * `@dino/core`'s `"./server"` export carries `"browser": null`
 * (`packages/core/package.json`), so a CLIENT bundle that imports
 * `@dino/core/server` should fail to resolve at build time — keys never
 * reach the browser (ADR 0009). This script proves that structurally,
 * instead of leaving it as something a developer has to remember to try by
 * hand:
 *
 *   1. Writes a throwaway `"use client"` page into `examples/pantry/app`
 *      that imports `@dino/core/server`.
 *   2. Runs a real production build (`next build`) against it.
 *   3. Asserts the build FAILS, and that it fails for the right reason — a
 *      module-resolution error naming the probe's own import — not some
 *      unrelated breakage.
 *   4. Cleans up BOTH the probe page and `.next/`, unconditionally (even
 *      if an assertion above fails), and restores `next-env.d.ts` to
 *      whatever it was before this ran — `next build` rewrites its two
 *      `.next/types/...` reference lines to the non-dev build paths, and
 *      `Docs/07-m1-boundary.md` already names a stale `.next/types` as
 *      something that once poisoned a later typecheck.
 *
 * A full `next build` is too slow for the default `pnpm -r test` suite, so
 * this is its own entry point: `pnpm --filter pantry guard` if that script
 * name exists in `examples/pantry/package.json`, otherwise run directly —
 *
 *   node examples/pantry/scripts/guard.mjs
 *
 * (see `examples/pantry/README.md`, "Browser guard" — M4 could not add a
 * `"guard"` script entry to `package.json` itself; that file is off limits
 * this milestone, so the direct command above is the supported entry
 * point).
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.join(scriptDir, "..");
const probeDir = path.join(appDir, "app", "dino-guard-probe");
const probeFile = path.join(probeDir, "page.tsx");
const nextDir = path.join(appDir, ".next");
const nextEnvFile = path.join(appDir, "next-env.d.ts");

const PROBE_SOURCE = `"use client";
// Throwaway probe, written and removed by scripts/guard.mjs on every run —
// never commit this file with content. A client component importing
// "@dino/core/server" must fail to resolve: that package's "./server"
// export carries "browser": null (packages/core/package.json), which is
// the structural guarantee that a model key can never reach the browser
// (Docs/decisions/0009-a-runtime-not-an-app.md).
import { createDino } from "@dino/core/server";

export default function DinoGuardProbePage() {
  void createDino;
  return null;
}
`;

function log(message) {
  process.stdout.write(`${message}\n`);
}

function cleanup() {
  rmSync(probeDir, { recursive: true, force: true });
  rmSync(nextDir, { recursive: true, force: true });
}

const originalNextEnv = existsSync(nextEnvFile) ? readFileSync(nextEnvFile, "utf8") : null;

let exitCode = 1;
try {
  mkdirSync(probeDir, { recursive: true });
  writeFileSync(probeFile, PROBE_SOURCE);

  log("dino browser guard: building examples/pantry with a client-side \"@dino/core/server\" import present...");
  const result = spawnSync("pnpm", ["exec", "next", "build"], {
    cwd: appDir,
    encoding: "utf8",
  });

  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  const buildFailed = result.status !== 0;
  // Turbopack's actual message (observed): `Module not found: Can't
  // resolve '@dino/core/server'`. Matched loosely enough to survive a
  // bundler message wording change without becoming a no-op check.
  const mentionsTheRightImport = /@dino\/core\/server/.test(output) && /module not found|can'?t resolve|failed to resolve/i.test(output);

  if (!buildFailed) {
    log("GUARD FAILED: `next build` SUCCEEDED with a \"use client\" page importing \"@dino/core/server\" — the browser export guard is not blocking a client import.");
    log(output);
    exitCode = 1;
  } else if (!mentionsTheRightImport) {
    log("GUARD FAILED: `next build` failed, but not with a resolution error naming \"@dino/core/server\" — this looks like an unrelated break, not the guard working. Build output:");
    log(output);
    exitCode = 1;
  } else {
    log("GUARD PASSED: `next build` failed to resolve \"@dino/core/server\" from a client component, as required.");
    exitCode = 0;
  }
} finally {
  cleanup();
  if (originalNextEnv !== null) {
    writeFileSync(nextEnvFile, originalNextEnv);
  } else {
    rmSync(nextEnvFile, { force: true });
  }
}

process.exit(exitCode);
