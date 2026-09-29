import fs from "node:fs";
import path from "node:path";

/**
 * `$DINO_STORE_PATH` names the *directory* (default `./.dino`), which holds
 * `connections.json` (this package) and `surfaces/` (Agent G). Read at call time,
 * not cached at module load, so tests can point it at a temp dir per run.
 */
export function resolveStoreDir(): string {
  const configured = process.env.DINO_STORE_PATH?.trim();
  return configured ? path.resolve(configured) : path.resolve(process.cwd(), ".dino");
}

export function resolveStorePath(): string {
  return path.join(resolveStoreDir(), "connections.json");
}

/**
 * E owns creating `.dino/` — other packages (G, writing `surfaces/` beneath it)
 * must not create it themselves. Idempotent; safe to call on every store access.
 */
export function ensureDinoDir(): string {
  const dir = resolveStoreDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}
