import { describe, it, expect, expectTypeOf } from "vitest";
import {
  RUNGS,
  surfaceStateSchema,
  surfaceStateSchemaFor,
  surfacePatchSchema,
  surfacePatchSchemaFor,
  defineIntents,
  intentResultSchemaFor,
  intentFailureSchema,
  isIntentFailure,
  inputEventSchema,
  interactionStateSchema,
  exportManifestSchema,
  type ResolveOutcome,
  type SurfaceState,
} from "./index";

const intents = defineIntents({
  FIND: "Find whether a specific item exists.",
  PLAN: "Decide what to cook from what is on hand.",
  RESTOCK: "Track what is running low.",
});
type Intent = (typeof intents)["names"][number];

const state: SurfaceState<Intent> = {
  id: "s1",
  mode: "RESTOCK",
  root: "root",
  components: {
    root: { id: "root", type: "RecordList", props: {}, children: ["a"] },
    a: { id: "a", type: "MetricTile", props: { value: 7 } },
  },
  data: { records: { pantry: { "item-7": { qty: 2 } } } },
  provenance: {
    "/records/pantry/item-7": [{ sourceId: "search_pantry", recordId: "item-7", label: "Paprika" }],
  },
  revision: 3,
};

describe("defineIntents", () => {
  it("infers the taxonomy as the exact literal union, not string", () => {
    // `keyof T` is an unordered union, so `names` cannot be an ORDERED tuple at
    // the type level — and order carries no meaning anywhere (the classifier takes
    // a criteria map, the enum is a set). What matters is that `Intent` is exactly
    // these three literals and nothing wider.
    expectTypeOf<Intent>().toEqualTypeOf<"FIND" | "PLAN" | "RESTOCK">();
    expectTypeOf(intents.names[0]).toEqualTypeOf<"FIND" | "PLAN" | "RESTOCK">();
    expect(intents.names).toEqual(["FIND", "PLAN", "RESTOCK"]);   // runtime order = insertion order
  });

  it("keeps the criteria as data the classifier reads", () => {
    expect(intents.criteria.PLAN).toMatch(/cook/);
  });

  it("builds an enum that narrows", () => {
    expect(intents.schema.parse("FIND")).toBe("FIND");
    expect(() => intents.schema.parse("MONITOR")).toThrow();
  });

  it("refuses an empty taxonomy and blank criteria", () => {
    expect(() => defineIntents({})).toThrow(/at least one/);
    expect(() => defineIntents({ X: "   " })).toThrow(/empty criteria/);
  });

  it("makes an exhaustive switch a compile-time obligation", () => {
    // If a fourth intent is added to `intents` without a case here, `never` fails
    // to typecheck. That is the whole point of a closed, inferred taxonomy.
    const label = (i: Intent): string => {
      switch (i) {
        case "FIND": return "find";
        case "PLAN": return "plan";
        case "RESTOCK": return "restock";
        default: { const exhaustive: never = i; throw new Error(String(exhaustive)); }
      }
    };
    expect(intents.names.map(label)).toEqual(["find", "plan", "restock"]);
  });
});

describe("surface schemas: default vs narrowed", () => {
  it("round-trips state losslessly through JSON", () => {
    const parsed = surfaceStateSchema.parse(state);
    expect(surfaceStateSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
  });

  it("the default schema accepts any mode string — the engine does not care", () => {
    expect(surfaceStateSchema.parse({ ...state, mode: "ANYTHING" }).mode).toBe("ANYTHING");
  });

  it("the narrowed schema rejects a mode outside the taxonomy", () => {
    const narrowed = surfaceStateSchemaFor(intents.schema);
    expect(narrowed.parse(state).mode).toBe("RESTOCK");
    expect(() => narrowed.parse({ ...state, mode: "MONITOR" })).toThrow();
  });

  it("discriminates every patch op, including updateData with provenance", () => {
    const ops = [
      { op: "addComponent", id: "b", component: { id: "b", type: "Prose", props: {} } },
      { op: "updateProps", id: "a", props: { value: 8 } },
      { op: "removeComponent", id: "a" },
      { op: "moveComponent", id: "a", parent: "root", index: 0 },
      { op: "updateData", path: "/x", value: 8, sources: [{ sourceId: "t", recordId: "r", label: "L" }] },
      { op: "updateData", path: "/x", value: 8, sources: null },
      { op: "setMode", mode: "PLAN" },
    ];
    for (const o of ops) expect(surfacePatchSchema.parse(o).op).toBe(o.op);
  });

  it("the narrowed patch schema rejects setMode outside the taxonomy", () => {
    const narrowed = surfacePatchSchemaFor(intents.schema);
    expect(narrowed.parse({ op: "setMode", mode: "FIND" }).op).toBe("setMode");
    expect(() => narrowed.parse({ op: "setMode", mode: "MONITOR" })).toThrow();
  });

  it("rejects an unknown op and a negative revision rather than coercing", () => {
    expect(() => surfacePatchSchema.parse({ op: "nope", id: "a" })).toThrow();
    expect(() => surfaceStateSchema.parse({ ...state, revision: -1 })).toThrow();
  });
});

describe("intent", () => {
  const ok = {
    mode: { choice: "PLAN", probabilities: { PLAN: 0.9, FIND: 0.1 }, confidence: 0.88 },
    rung: { choice: "takeover", probabilities: { takeover: 0.8 }, confidence: 0.7 },
    continuity: { choice: "extend", probabilities: { extend: 0.95 }, confidence: 0.9 },
    scope: { choice: "pantry", probabilities: { pantry: 0.99 }, confidence: 0.97 },
    slots: { item: "paprika", owner: null },
    latencyMs: 114,
    modelVersion: "jev-1.13.0",
  };
  const schema = intentResultSchemaFor(intents);

  it("accepts a well-formed result and rejects a mode outside the taxonomy", () => {
    expect(schema.parse(ok).mode.choice).toBe("PLAN");
    expect(() => schema.parse({ ...ok, mode: { ...ok.mode, choice: "MONITOR" } })).toThrow();
  });

  it("rejects confidence outside 0..1 and a missing model version", () => {
    expect(() => schema.parse({ ...ok, mode: { ...ok.mode, confidence: 1.4 } })).toThrow();
    expect(() => schema.parse({ ...ok, modelVersion: undefined })).toThrow();
  });

  it("narrows failure from success without a fallback path", () => {
    const fail = intentFailureSchema.parse({ failed: true, reason: "rate_limited", latencyMs: 12 });
    const outcomes: ResolveOutcome<Intent>[] = [schema.parse(ok) as ResolveOutcome<Intent>, fail];
    expect(outcomes.filter(isIntentFailure)).toHaveLength(1);
  });

  it("a manipulation event carries its rendered sentence, and works without one", () => {
    const withText = inputEventSchema.parse({
      kind: "manipulation", componentId: "c", action: "filter", payload: { days: 7 },
      description: "Filtered to items expiring within 7 days", at: "2026-09-30T00:00:00Z",
    });
    expect(withText.kind === "manipulation" && withText.description).toContain("expiring");
    expect(() => inputEventSchema.parse({
      kind: "manipulation", componentId: "c", action: "sort", payload: {}, at: "2026-09-30T00:00:00Z",
    })).not.toThrow();
  });
});

describe("decisions encoded in the contracts", () => {
  it("three rungs, text at the bottom, no inline", () => {
    expect(RUNGS).toEqual(["text", "card", "takeover"]);
    expect(RUNGS).not.toContain("inline");
  });

  it("interaction state covers every phase that must hold live patches", () => {
    for (const s of ["idle", "hovering", "selecting", "manipulating"]) {
      expect(interactionStateSchema.parse(s)).toBe(s);
    }
  });

  it("an export always states when it was true", () => {
    const m = { surfaceId: "s1", componentTypes: ["RecordList"], recordCount: 7, sources: [], bytes: 1024 };
    expect(() => exportManifestSchema.parse(m)).toThrow();
    expect(exportManifestSchema.parse({ ...m, asOf: "2026-09-30T00:00:00Z" }).asOf).toBeTruthy();
  });
});
