import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveAllowedFolders } from "./allowlist";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VAULT = path.join(HERE, "fixtures", "vault");

describe("resolveAllowedFolders — the allowlist is a boundary, not a hint", () => {
  it("indexes nothing when settings are entirely absent", async () => {
    const result = await resolveAllowedFolders(undefined);
    expect(result.folders).toEqual([]);
  });

  it("indexes nothing when settings are null", async () => {
    const result = await resolveAllowedFolders(null);
    expect(result.folders).toEqual([]);
  });

  it("indexes nothing when the allowlist is an empty array — no fallback to the corpus root", async () => {
    const result = await resolveAllowedFolders({ root: VAULT, allowlist: [] });
    expect(result.folders).toEqual([]);
  });

  it("indexes nothing when root is configured but allowlist is missing", async () => {
    const result = await resolveAllowedFolders({ root: VAULT } as never);
    expect(result.folders).toEqual([]);
  });

  it("resolves exactly the allowlisted folders and no others — a folder outside the allowlist is never indexed", async () => {
    const result = await resolveAllowedFolders({ root: VAULT, allowlist: ["Notes"] });
    expect(result.folders).toEqual([await realpath(path.join(VAULT, "Notes"))]);
    // Private and Journal exist in the vault but were never allowlisted.
    expect(result.folders.some((f) => f.includes("Private"))).toBe(false);
    expect(result.folders.some((f) => f.includes("Journal"))).toBe(false);
  });

  it("rejects a '..' traversal attempt instead of resolving it", async () => {
    const result = await resolveAllowedFolders({ root: VAULT, allowlist: ["../outside"] });
    expect(result.folders).toEqual([]);
    expect(result.rejected).toEqual([
      { entry: "../outside", reason: "traversal ('..') is not allowed" },
    ]);
  });

  it("rejects a nested '..' traversal attempt", async () => {
    const result = await resolveAllowedFolders({ root: VAULT, allowlist: ["Notes/../../outside"] });
    expect(result.folders).toEqual([]);
    expect(result.rejected[0]?.reason).toMatch(/traversal/);
  });

  it("rejects an absolute path entry", async () => {
    const result = await resolveAllowedFolders({ root: VAULT, allowlist: ["/etc"] });
    expect(result.folders).toEqual([]);
    expect(result.rejected[0]?.reason).toMatch(/absolute/);
  });

  it("rejects a symlink planted inside the root that escapes it", async () => {
    // fixtures/vault/Escape -> fixtures/outside, a real symlink on disk.
    const result = await resolveAllowedFolders({ root: VAULT, allowlist: ["Escape"] });
    expect(result.folders).toEqual([]);
    expect(result.rejected[0]?.reason).toMatch(/resolves outside root/);
  });

  it("rejects a non-existent entry rather than throwing", async () => {
    const result = await resolveAllowedFolders({ root: VAULT, allowlist: ["DoesNotExist"] });
    expect(result.folders).toEqual([]);
    expect(result.rejected[0]?.reason).toMatch(/does not exist/);
  });

  it("indexes nothing, without throwing, when the root itself does not exist", async () => {
    const result = await resolveAllowedFolders({
      root: path.join(HERE, "fixtures", "does-not-exist"),
      allowlist: ["Notes"],
    });
    expect(result.folders).toEqual([]);
  });

  it("resolves multiple valid entries and keeps rejecting the bad ones alongside them", async () => {
    const result = await resolveAllowedFolders({
      root: VAULT,
      allowlist: ["Notes", "Journal", "../outside"],
    });
    expect(result.folders).toHaveLength(2);
    expect(result.rejected).toHaveLength(1);
  });
});

async function realpath(p: string): Promise<string> {
  const { promises: fs } = await import("node:fs");
  return fs.realpath(p);
}
