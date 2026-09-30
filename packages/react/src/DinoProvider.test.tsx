import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { z } from "zod";
import { defineIntents, type SurfaceState, type TurnFrame } from "@dino/core";
import { DinoProvider, useDino } from "./DinoProvider";
import { DinoSurface } from "./DinoSurface";
import { createReactCatalog, type ComponentSpec } from "./catalog";
import type { DinoClient } from "./client";

type Intent = "FIND" | "PLAN" | "RESTOCK";
const intents = defineIntents({ FIND: "find", PLAN: "plan", RESTOCK: "restock" });

const fixtureSpec: ComponentSpec<Intent> = {
  type: "Fixture",
  tier: 1,
  description: "fixture",
  modes: ["FIND"],
  propsSchema: z.object({ label: z.string() }),
  manipulations: [
    {
      action: "rename",
      payloadSchema: z.object({ componentId: z.string(), label: z.string() }),
      describe: (p) => `Rename to ${(p as { label: string }).label}`,
      fastPath: (p) => {
        const { componentId, label } = p as { componentId: string; label: string };
        return [{ op: "updateProps", id: componentId, props: { label } }];
      },
    },
  ],
  render: (props, ctx) => (
    <button type="button" onClick={() => ctx.emit("rename", { componentId: "root", label: "renamed" })}>
      {(props as { label: string }).label}
    </button>
  ),
};

const catalog = createReactCatalog([fixtureSpec]);

function initialState(): SurfaceState<Intent> {
  return {
    id: "s1",
    mode: "FIND",
    root: "root",
    components: { root: { id: "root", type: "Fixture", props: { label: "original" } } },
    data: {},
    provenance: {},
    revision: 0,
  };
}

function fakeClient(frames: TurnFrame<Intent>[]): DinoClient<Intent> {
  return {
    intents,
    catalog,
    async *turn() {
      for (const frame of frames) yield frame;
    },
  };
}

afterEach(cleanup);

describe("DinoProvider + DinoSurface", () => {
  it("renders the initial surface via the catalog", () => {
    render(
      <DinoProvider client={fakeClient([])} initialState={initialState()} catalog={catalog}>
        <DinoSurface />
      </DinoProvider>,
    );
    expect(screen.getByText("original")).toBeTruthy();
  });

  it("applies a fastPath manipulation immediately, with no server round-trip", () => {
    render(
      <DinoProvider client={fakeClient([])} initialState={initialState()} catalog={catalog}>
        <DinoSurface />
      </DinoProvider>,
    );
    fireEvent.click(screen.getByText("original"));
    expect(screen.getByText("renamed")).toBeTruthy();
  });

  function TriggerButton() {
    const { submitUtterance } = useDino<Intent>();
    return (
      <button type="button" onClick={() => submitUtterance("do we have paprika")}>
        ask
      </button>
    );
  }

  it("applies patches streamed from a turn and marks the transcript entry done", async () => {
    function Probe() {
      const { transcript } = useDino<Intent>();
      return <p data-testid="status">{transcript[0]?.status ?? "none"}</p>;
    }
    const frames: TurnFrame<Intent>[] = [
      { kind: "resolve", outcome: { mode: { choice: "FIND", probabilities: { FIND: 0.9 }, confidence: 0.9 }, rung: { choice: "takeover", probabilities: {}, confidence: 0.9 }, continuity: { choice: "extend", probabilities: {}, confidence: 0.9 }, scope: { choice: "pantry", probabilities: {}, confidence: 0.9 }, slots: {}, latencyMs: 5, modelVersion: "jev-1.13.0" } },
      { kind: "patches", patches: [{ op: "updateProps", id: "root", props: { label: "from server" } }] },
    ];
    render(
      <DinoProvider client={fakeClient(frames)} initialState={initialState()} catalog={catalog}>
        <DinoSurface />
        <Probe />
        <TriggerButton />
      </DinoProvider>,
    );
    fireEvent.click(screen.getByText("ask"));
    await waitFor(() => expect(screen.getByText("from server")).toBeTruthy());
    expect(screen.getByTestId("status").textContent).toBe("done");
  });

  it("surfaces a typed failure without throwing", async () => {
    function Probe() {
      const { transcript } = useDino<Intent>();
      const turn = transcript[0];
      return <p>{turn?.status === "failed" ? `failed:${turn.failure?.reason}` : "pending"}</p>;
    }
    const frames: TurnFrame<Intent>[] = [{ kind: "failure", reason: "not_configured", detail: "no key" }];
    render(
      <DinoProvider client={fakeClient(frames)} initialState={initialState()} catalog={catalog}>
        <Probe />
        <TriggerButton />
      </DinoProvider>,
    );
    fireEvent.click(screen.getByText("ask"));
    await waitFor(() => expect(screen.getByText("failed:not_configured")).toBeTruthy());
  });
});
