import { describe, expect, it } from "vitest";
import type { SurfaceState } from "../contracts/surface";
import { deserialize, serialize } from "./serialize";

function state(): SurfaceState {
  return {
    id: "s",
    mode: "LOCATE",
    root: "root",
    components: { root: { id: "root", type: "panel", props: { title: "R" }, children: [] } },
    data: { notes: "hi", nested: { count: 3 } },
    provenance: { "/notes": [{ sourceId: "p", recordId: "r", label: "L", href: "https://x" }] },
    revision: 4,
  };
}

describe("serialize / deserialize", () => {
  it("round-trips a state", () => {
    const s = state();
    expect(deserialize(serialize(s))).toEqual(s);
  });

  it("throws on malformed JSON", () => {
    expect(() => deserialize("{not json")).toThrow();
  });

  it("throws when the parsed value fails the schema", () => {
    expect(() => deserialize(JSON.stringify({ id: "s" }))).toThrow();
  });
});
