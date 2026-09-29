import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { ComponentCatalog, ComponentSpec } from "@/contracts/component";
import type { SurfaceState } from "@/contracts/surface";
import { dispatchManipulation } from "./manipulate";

const spec: ComponentSpec = {
  type: "Fixture",
  tier: 1,
  description: "fixture",
  modes: ["MONITOR"],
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
  render: () => null,
};

const catalog: ComponentCatalog = {
  list: () => [spec],
  get: (type) => (type === "Fixture" ? spec : undefined),
  forMode: () => [spec],
};

function state(): SurfaceState {
  return {
    id: "s1",
    mode: "MONITOR",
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

  it("sets InputEvent.componentId from the render-tree node id the shell closed over, not from payload", () => {
    // Prose's citeSource carries no componentId in its payload at all — the
    // closed-over id is the only source for the top-level field.
    const result = dispatchManipulation("c1", "requiresResolve", { unrelated: true }, state(), catalog, () => "t");
    expect(result.kind).toBe("resolve");
    expect(result.kind === "resolve" && result.event.kind === "manipulation" && result.event.componentId).toBe("c1");
  });

  it("returns 'unknown' for an action with no registered ManipulationSpec, rather than fabricating a description", () => {
    const result = dispatchManipulation("c1", "notARealAction", {}, state(), catalog, () => "t");
    expect(result).toEqual({ kind: "unknown" });
  });

  it("returns 'unknown' for a componentId not present on the surface", () => {
    const result = dispatchManipulation("missing", "toggle", {}, state(), catalog, () => "t");
    expect(result).toEqual({ kind: "unknown" });
  });
});
