import { describe, expect, it } from "vitest";
import { PatchStreamScanner } from "./incrementalPatches";

const PATCH_A = { op: "setMode", mode: "MONITOR" };
const PATCH_B = { op: "removeComponent", id: "c1" };

/** Splits a string into small arbitrary chunks — streaming deltas rarely
 *  align with any meaningful boundary. */
function chunk(text: string, size: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

describe("PatchStreamScanner", () => {
  it("emits each patch as soon as its closing brace arrives, not waiting for the whole array", () => {
    const scanner = new PatchStreamScanner();
    const full = JSON.stringify({ patches: [PATCH_A, PATCH_B] });

    const emitted: unknown[] = [];
    for (const piece of chunk(full, 5)) {
      emitted.push(...scanner.push(piece));
    }

    expect(emitted).toEqual([PATCH_A, PATCH_B]);
  });

  it("finalize() returns the authoritative full parse even if incremental scanning missed something", () => {
    const scanner = new PatchStreamScanner();
    const full = JSON.stringify({ patches: [PATCH_A, PATCH_B] });
    scanner.push(full); // one shot, no incremental boundary crossed mid-object
    expect(scanner.finalize()).toEqual([PATCH_A, PATCH_B]);
  });

  it("does not mistake a brace inside a string value for a structural boundary", () => {
    const scanner = new PatchStreamScanner();
    const tricky = { op: "updateData", path: "/x", value: "a { b } c", sources: null };
    const full = JSON.stringify({ patches: [tricky] });
    const emitted = scanner.push(full);
    expect(emitted).toEqual([tricky]);
  });

  it("skips an element that fails schema validation but keeps scanning", () => {
    const scanner = new PatchStreamScanner();
    const bad = { op: "notARealOp" };
    const full = JSON.stringify({ patches: [bad, PATCH_A] });
    const emitted = scanner.push(full);
    expect(emitted).toEqual([PATCH_A]);
  });

  it("finalize() throws on a malformed final buffer", () => {
    const scanner = new PatchStreamScanner();
    scanner.push('{"patches": [ not valid json');
    expect(() => scanner.finalize()).toThrow();
  });
});
