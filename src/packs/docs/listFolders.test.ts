import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listFolders } from "./listFolders";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VAULT = path.join(HERE, "fixtures", "vault");

describe("listFolders", () => {
  it("lists every nested folder under root, directory names only", async () => {
    const folders = await listFolders(VAULT);
    expect(folders).toEqual(
      expect.arrayContaining(["Notes", "Notes/sub", "Journal", "Private"]),
    );
  });

  it("excludes a symlink that escapes root from the listing entirely — never offered as pickable", async () => {
    const folders = await listFolders(VAULT);
    expect(folders).not.toContain("Escape");
    expect(folders.some((f) => f.includes("outside"))).toBe(false);
  });

  it("returns an empty list for a root that does not exist", async () => {
    const folders = await listFolders(path.join(HERE, "fixtures", "does-not-exist"));
    expect(folders).toEqual([]);
  });
});
