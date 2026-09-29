import { describe, expect, it } from "vitest";
import { DataPathError } from "./errors";
import {
  decodeSegment,
  encodeSegment,
  enumerateLeafPaths,
  findRestorePoint,
  getAtPath,
  parseDataPath,
  setAtPath,
} from "./data-path";

describe("parseDataPath", () => {
  it("splits and decodes segments", () => {
    expect(parseDataPath("/cohorts/churned/count")).toEqual(["cohorts", "churned", "count"]);
  });

  it("decodes ~1 and ~0 escapes", () => {
    expect(parseDataPath("/a~1b/c~0d")).toEqual(["a/b", "c~d"]);
  });

  it("throws without a leading slash", () => {
    expect(() => parseDataPath("cohorts")).toThrow(DataPathError);
  });

  it('throws on a bare "/"', () => {
    expect(() => parseDataPath("/")).toThrow(DataPathError);
  });
});

describe("encodeSegment / decodeSegment", () => {
  it("round-trips special characters", () => {
    const raw = "weird/key~name";
    expect(decodeSegment(encodeSegment(raw))).toBe(raw);
  });
});

describe("getAtPath", () => {
  it("reads a nested value", () => {
    const data = { cohorts: { churned: { count: 12 } } };
    expect(getAtPath(data, ["cohorts", "churned", "count"])).toEqual({ exists: true, value: 12 });
  });

  it("reports exists:false for a missing intermediate", () => {
    const data = { cohorts: {} };
    expect(getAtPath(data, ["cohorts", "churned", "count"])).toEqual({ exists: false, value: undefined });
  });

  it("indexes arrays", () => {
    const data = { list: ["a", "b", "c"] };
    expect(getAtPath(data, ["list", "1"])).toEqual({ exists: true, value: "b" });
  });

  it("reports exists:false for an out-of-range array index", () => {
    const data = { list: ["a"] };
    expect(getAtPath(data, ["list", "5"])).toEqual({ exists: false, value: undefined });
  });
});

describe("setAtPath", () => {
  it("creates intermediate objects", () => {
    expect(setAtPath({}, ["cohorts", "churned", "count"], 5)).toEqual({ cohorts: { churned: { count: 5 } } });
  });

  it("does not mutate the input", () => {
    const data = { cohorts: { count: 1 } };
    const next = setAtPath(data, ["cohorts", "count"], 2);
    expect(data.cohorts.count).toBe(1);
    expect(next).toEqual({ cohorts: { count: 2 } });
  });

  it("pads with null when writing past the current array length", () => {
    const data = { list: ["a"] };
    expect(setAtPath(data, ["list", "3"], "x")).toEqual({ list: ["a", null, null, "x"] });
  });

  it("deletes the key when value is undefined", () => {
    const data = { a: 1, b: 2 };
    expect(setAtPath(data, ["a"], undefined)).toEqual({ b: 2 });
  });

  it("nulls out a non-trailing array element when value is undefined (never shifts)", () => {
    // Splicing would be un-invertible through updateData's set-at-index
    // write semantics — see the `deleteIn` comment in data-path.ts.
    const data = { list: ["a", "b", "c"] };
    expect(setAtPath(data, ["list", "1"], undefined)).toEqual({ list: ["a", null, "c"] });
  });

  it("shrinks the array when the deleted element is trailing", () => {
    const data = { list: ["a", "b", "c"] };
    expect(setAtPath(data, ["list", "2"], undefined)).toEqual({ list: ["a", "b"] });
  });

  it("throws for a non-numeric segment against an array", () => {
    const data = { list: ["a", "b"] };
    expect(() => setAtPath(data, ["list", "first"], "x")).toThrow(DataPathError);
  });
});

describe("findRestorePoint", () => {
  it("targets the leaf directly when the full path already exists", () => {
    expect(findRestorePoint({ a: 1 }, ["a"])).toEqual({ path: ["a"], value: 1 });
  });

  it("targets the shallowest missing key when a write would auto-vivify", () => {
    // { } -> updateData("/scratch/0", ...) would create `scratch` from
    // nothing; the inverse must delete `scratch` wholesale, not just "0".
    expect(findRestorePoint({}, ["scratch", "0"])).toEqual({ path: ["scratch"], value: undefined });
  });

  it("stops at an existing non-container value the write would overwrite through", () => {
    // data.notes is a bare `null`; writing "/notes/0" replaces it with an
    // object. The inverse must restore the original `null`, not just try
    // to delete "0" out of something that was never an object.
    expect(findRestorePoint({ notes: null }, ["notes", "0"])).toEqual({ path: ["notes"], value: null });
  });

  it("does not treat an existing container as a divergence point", () => {
    expect(findRestorePoint({ cohorts: { count: 1 } }, ["cohorts", "count"])).toEqual({
      path: ["cohorts", "count"],
      value: 1,
    });
  });
});

describe("enumerateLeafPaths", () => {
  it("lists leaf paths, including empty containers as their own leaf", () => {
    const data = {
      cohorts: { churned: { count: 12 }, active: {} },
      notes: "hi",
      list: [1, 2],
      empty: [],
    };
    const paths = enumerateLeafPaths(data).sort();
    expect(paths).toEqual(
      ["/cohorts/active", "/cohorts/churned/count", "/empty", "/list/0", "/list/1", "/notes"].sort(),
    );
  });
});
