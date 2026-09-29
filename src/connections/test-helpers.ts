import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** A fresh temp directory to point `$DINO_STORE_PATH` at, so tests never touch a
 *  real `.dino/` and never see another test's store. */
export function makeTempStoreDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "dino-connections-test-"));
}

export function removeDir(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
}
