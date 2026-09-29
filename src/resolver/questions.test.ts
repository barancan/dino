import { describe, expect, it } from "vitest";
import { buildProjection } from "./projection";
import { buildQuestions, NO_TARGET } from "./questions";
import { NO_SCOPE } from "./scope";

describe("buildQuestions", () => {
  it("builds exactly one batched question map with mode, rung, continuity, scope — no slot question when the surface has no components", () => {
    const projection = buildProjection({ kind: "ambient", trigger: "cold-start", at: "t" }, null, []);
    const questions = buildQuestions(projection, [NO_SCOPE]);
    expect(Object.keys(questions).sort()).toEqual(["continuity", "mode", "rung", "scope"]);
  });

  it("adds a slot_target question, closed over the surface's own component types plus a none sentinel, when components are present", () => {
    const projection = buildProjection(
      { kind: "utterance", text: "expand the timeline", at: "t" },
      {
        id: "s",
        mode: "INVESTIGATE",
        root: "root",
        components: {
          root: { id: "root", type: "Timeline", props: {} },
          a: { id: "a", type: "MetricTile", props: {} },
        },
        data: {},
        provenance: {},
        revision: 0,
      },
      [],
    );
    const questions = buildQuestions(projection, ["linear", NO_SCOPE]);
    expect(Object.keys(questions).sort()).toEqual(["continuity", "mode", "rung", "scope", "slot_target"]);
    // Every question's criteria is a closed set — no free text field anywhere.
    const slotTarget = questions.slot_target as { criteria: Record<string, unknown> };
    expect(Object.keys(slotTarget.criteria).sort()).toEqual(["MetricTile", NO_TARGET, "Timeline"].sort());
  });

  it("scope criteria are exactly the candidates handed in, nothing invented", () => {
    const projection = buildProjection({ kind: "ambient", trigger: "cold-start", at: "t" }, null, []);
    const questions = buildQuestions(projection, ["linear", "docs", NO_SCOPE]);
    const scope = questions.scope as { criteria: Record<string, unknown> };
    expect(Object.keys(scope.criteria).sort()).toEqual(["docs", "linear", NO_SCOPE].sort());
  });
});
