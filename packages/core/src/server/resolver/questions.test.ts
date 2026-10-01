import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineIntents } from "../../contracts/intent";
import type { AnyTool } from "../../contracts/tool";
import { buildQuestions, NO_TARGET } from "./questions";
import { NO_SCOPE } from "./scope";

const intents = defineIntents({
  FIND: "Find whether a specific item exists.",
  PLAN: "Decide what to cook from what is on hand.",
  RESTOCK: "Track what is running low.",
});

describe("buildQuestions", () => {
  it("builds mode/rung/continuity/scope from the developer's intents, three rungs only", () => {
    const q = buildQuestions(intents, { event: "x", surfaceMode: null, componentTypes: [], activeScope: null, recentIntents: [] }, [NO_SCOPE]);
    expect(Object.keys(q.mode!.criteria as object)).toEqual(["FIND", "PLAN", "RESTOCK"]);
    expect(Object.keys(q.rung!.criteria as object)).toEqual(["text", "card", "takeover"]);
    expect(q.slot_target).toBeUndefined();
  });

  it("adds slot_target only when the projection has component types", () => {
    const q = buildQuestions(
      intents,
      { event: "x", surfaceMode: "FIND", componentTypes: ["RecordList"], activeScope: null, recentIntents: [] },
      [NO_SCOPE],
    );
    expect(Object.keys(q.slot_target!.criteria as object)).toEqual(["RecordList", NO_TARGET]);
  });

  it("builds the scope question's criteria from the declaring tools' own descriptions (task #22)", () => {
    const pantryTool: AnyTool = {
      name: "expiring_items",
      kind: "fetch",
      scopes: ["pantry"],
      description: "Pantry items expiring within N days, soonest first.",
      input: z.object({}),
      run: async () => ({ records: [] }),
    };
    const q = buildQuestions(
      intents,
      { event: "x", surfaceMode: null, componentTypes: [], activeScope: null, recentIntents: [] },
      ["pantry", NO_SCOPE],
      [pantryTool],
    );
    expect(q.scope!.criteria).toEqual({
      pantry: { what: "Pantry items expiring within N days, soonest first." },
      [NO_SCOPE]: "Not tied to any particular data scope.",
    });
  });
});
