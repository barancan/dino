import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { ComponentMeta } from "../contracts/component";
import type { SurfaceState } from "../contracts/surface";
import { createCatalogMeta } from "../catalog/catalogMeta";
import { dispatchManipulation } from "./manipulate";

type Intent = "FIND" | "PLAN" | "RESTOCK";

const meta: ComponentMeta<Intent> = {
  type: "Fixture",
  tier: 1,
  description: "fixture",
  modes: ["FIND"],
  propsSchema: z.object({}),
  manipulations: [
    {
      action: "toggle",
      payloadSchema: z.object({ componentId: z.string(), on: z.boolean() }),
      describe: (payload) => `Toggle ${(payload as { on: boolean }).on ? "on" : "off"}`,
      fastPath: (payload) => {
        const { componentId, on } = payload as { componentId: string; on: boolean };
        return [{ op: "updateProps", id: componentId, props: { on } }];
      },
    },
    {
      action: "requiresResolve",
      payloadSchema: z.object({}),
      describe: () => "Something that needs the model",
      // no fastPath
    },
  ],
};

const catalog = createCatalogMeta<Intent>([meta]);

function state(): SurfaceState<Intent> {
  return {
    id: "s1",
    mode: "FIND",
    root: "c1",
    components: { c1: { id: "c1", type: "Fixture", props: {} } },
    data: {},
    provenance: {},
    revision: 0,
  };
}

describe("dispatchManipulation", () => {
  it("applies fastPath directly and never builds an InputEvent when one is available", () => {
    const result = dispatchManipulation("c1", "toggle", { componentId: "c1", on: true }, state(), catalog, () => "t");
    expect(result).toEqual({ kind: "fastPath", patches: [{ op: "updateProps", id: "c1", props: { on: true } }] });
  });

  it("falls back to resolving, populating InputEvent.description from ManipulationSpec.describe (the single most important wiring)", () => {
    const result = dispatchManipulation("c1", "requiresResolve", {}, state(), catalog, () => "2026-09-30T00:00:00Z");
    expect(result).toEqual({
      kind: "resolve",
      event: {
        kind: "manipulation",
        componentId: "c1",
        action: "requiresResolve",
        payload: {},
        description: "Something that needs the model",
        at: "2026-09-30T00:00:00Z",
      },
    });
  });

  it("returns unknown for a component id not on the surface", () => {
    expect(dispatchManipulation("nope", "toggle", {}, state(), catalog, () => "t")).toEqual({ kind: "unknown" });
  });

  it("returns unknown for an action with no registered manipulation", () => {
    expect(dispatchManipulation("c1", "nope", {}, state(), catalog, () => "t")).toEqual({ kind: "unknown" });
  });
});
