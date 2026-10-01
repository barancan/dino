/**
 * Shared "is the live gate open" check for `classify.live.test.ts` and
 * `evals/run-live-eval.test.ts` — the ONLY two files in this example that touch
 * `examples/pantry/.env.local`, and both do it through this one loader so the logic
 * can't drift between them. Skips itself unless BOTH `TYPESAFE_API_KEY` (on disk or
 * already in the environment) AND `DINO_LIVE=1` are set — the second gate exists so a
 * developer with a key on disk doesn't spend classifier calls, and inherit network
 * flakiness, on every ordinary `pnpm -r test`.
 *
 * Why a loader instead of a static import of `.env.local`: vitest does not load
 * `.env.local` itself, and ESM hoists static imports — a `dino.config.ts` import would
 * be evaluated with an empty key before any loader ran. Callers that need `dino`
 * configured must `await import("../dino.config")` AFTER calling `loadEnvLocal()`.
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve as resolvePath, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const envPath = resolvePath(here, "..", ".env.local"); // examples/pantry/.env.local

let loaded = false;

export function loadEnvLocal(): void {
  if (loaded) return;
  loaded = true;
  if (!existsSync(envPath)) return;
  for (const raw of readFileSync(envPath, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (!(key in process.env)) process.env[key] = val;
  }
}

export function hasLiveKey(): boolean {
  loadEnvLocal();
  return Boolean(process.env.TYPESAFE_API_KEY) && process.env.DINO_LIVE === "1";
}
