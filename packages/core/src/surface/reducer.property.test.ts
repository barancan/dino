import { describe, expect, it } from "vitest";
import type { SurfacePatch } from "../contracts/surface";
import { applyBatch, applyPatch } from "./reducer";
import { permissiveValidator } from "./testing/validators";
import { deepEqual } from "./testing/deep-equal";
import { generateSequence, randomPatch, randomState } from "./testing/generators";
import { Rng } from "./testing/rng";

const CASES = 1500;

describe("property: invertibility", () => {
  it("applying a random patch sequence then its inverses in reverse returns byte-identical original state", () => {
    for (let seed = 0; seed < CASES; seed++) {
      const rng = new Rng(seed * 2 + 1);
      const { state } = randomState(rng);
      const { finalState, inverses } = generateSequence(rng, state, 20, permissiveValidator);

      const undone = applyBatch(finalState, [...inverses].reverse(), permissiveValidator);
      expect(undone.ok, `seed ${seed}: undo batch should apply cleanly`).toBe(true);
      if (!undone.ok) continue;
      expect(deepEqual(undone.state, state), `seed ${seed}: state should be byte-identical after full undo`).toBe(
        true,
      );
    }
  });
});

describe("property: updateData never restructures components", () => {
  it("a random sequence of updateData-only patches never changes state.components", () => {
    for (let seed = 0; seed < CASES; seed++) {
      const rng = new Rng(seed * 2 + 2);
      const { state } = randomState(rng);
      let current = state;
      const originalComponents = state.components;
      for (let step = 0; step < 15; step++) {
        const path = `/${rng.pick(["cohorts", "metrics", "notes", "scratch", "list"])}${
          rng.bool(0.5) ? `/${rng.pick(["count", "label", "0", "nested"])}` : ""
        }`;
        const value = rng.bool(0.15) ? undefined : rng.bool() ? rng.int(1000) : rng.pick(["x", "y", null]);
        const patch: SurfacePatch = { op: "updateData", path, value };
        const result = applyPatch(current, patch, permissiveValidator);
        if (!result.ok) continue; // malformed generated path (e.g. non-numeric array index) — skip
        // Reference equality, not just deep-equality: updateData must be the
        // cheap path and must never even copy `components`.
        expect(result.state.components, `seed ${seed} step ${step}`).toBe(originalComponents);
        current = result.state;
      }
      expect(current.components).toBe(originalComponents);
    }
  });
});

describe("property: batch atomicity", () => {
  it("a batch with one deliberately invalid patch spliced in fails entirely, leaving state untouched", () => {
    for (let seed = 0; seed < CASES; seed++) {
      const rng = new Rng(seed * 2 + 3);
      const { state } = randomState(rng);
      const snapshot = JSON.parse(JSON.stringify(state));

      const prefixLength = rng.int(3);
      const prefix: SurfacePatch[] = [];
      let cursor = state;
      for (let i = 0; i < prefixLength; i++) {
        const patch = randomPatch(rng, cursor);
        if (!patch) continue;
        const result = applyPatch(cursor, patch, permissiveValidator);
        if (!result.ok) continue;
        prefix.push(patch);
        cursor = result.state;
      }

      const invalidPatch: SurfacePatch = { op: "updateProps", id: "definitely-not-a-real-id", props: {} };
      const suffixLength = rng.int(2);
      const suffix: SurfacePatch[] = [];
      for (let i = 0; i < suffixLength; i++) {
        suffix.push({ op: "setMode", mode: rng.pick(["LOCATE", "MONITOR", "COMPARE"]) });
      }

      const batch = [...prefix, invalidPatch, ...suffix];
      const result = applyBatch(state, batch, permissiveValidator);
      expect(result.ok, `seed ${seed}`).toBe(false);
      expect(deepEqual(state, snapshot), `seed ${seed}: original state object must be untouched`).toBe(true);
    }
  });
});
