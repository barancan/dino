import { describe, expect, it } from "vitest";
import { deserialize, serialize } from "./serialize";
import { deepEqual } from "./testing/deep-equal";
import { generateSequence, randomState } from "./testing/generators";
import { permissiveValidator } from "./testing/validators";
import { Rng } from "./testing/rng";

const CASES = 1500;

describe("property: serialization round-trips losslessly", () => {
  it("serialize -> deserialize returns a byte-identical (deep-equal) state, across freshly generated and mutated states", () => {
    for (let seed = 0; seed < CASES; seed++) {
      const rng = new Rng(seed * 2 + 7);
      const { state } = randomState(rng);
      // Half the cases: the fresh generated state. Other half: run it
      // through a handful of patches first, so we also cover states shaped
      // by deletions (undefined-sentinel keys removed), reparenting, etc.
      const subject = seed % 2 === 0 ? state : generateSequence(rng, state, 8, permissiveValidator).finalState;

      const json = serialize(subject);
      expect(() => JSON.parse(json)).not.toThrow();
      const roundTripped = deserialize(json);
      expect(deepEqual(roundTripped, subject), `seed ${seed}`).toBe(true);
    }
  });
});
