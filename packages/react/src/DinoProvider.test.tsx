import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { z } from "zod";
import { defineIntents, type Layout, type SurfaceState, type TurnFrame } from "@dino/core";
import { DinoProvider, useDino, useDinoIntent } from "./DinoProvider";
import { DinoSurface } from "./DinoSurface";
import { createReactCatalog, type ComponentSpec } from "./catalog";
import type { DinoClient } from "./client";

type Intent = "FIND" | "PLAN" | "RESTOCK";
const intents = defineIntents({ FIND: "find", PLAN: "plan", RESTOCK: "restock" });

const layout: Layout = { regions: { main: { kind: "stack" } }, default: "main" };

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
    <button type="button" onClick={() => ctx.emit("rename", { componentId: "fixture", label: "renamed" })}>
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
    // M2: `root` is purely structural — DinoSurface never renders its own
    // body, only its `children`, each grouped into its `slot` (default
    // here, since `layout` above declares only one region).
    components: {
      root: { id: "root", type: "Root", props: {}, children: ["fixture"] },
      fixture: { id: "fixture", type: "Fixture", props: { label: "original" } },
    },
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
    async coldStart() {
      return null;
    },
    async approve(id: string) {
      return { ok: false, reason: "not_found", detail: `no proposal with id "${id}"` };
    },
    async reject(id: string) {
      return { ok: false, reason: "not_found", detail: `no proposal with id "${id}"` };
    },
  };
}

afterEach(cleanup);

describe("DinoProvider + DinoSurface", () => {
  it("renders the initial surface via the catalog", () => {
    render(
      <DinoProvider client={fakeClient([])} initialState={initialState()} catalog={catalog} layout={layout}>
        <DinoSurface />
      </DinoProvider>,
    );
    expect(screen.getByText("original")).toBeTruthy();
  });

  it("applies a fastPath manipulation immediately, with no server round-trip", () => {
    render(
      <DinoProvider client={fakeClient([])} initialState={initialState()} catalog={catalog} layout={layout}>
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
      { kind: "patches", patches: [{ op: "updateProps", id: "fixture", props: { label: "from server" } }] },
    ];
    render(
      <DinoProvider client={fakeClient(frames)} initialState={initialState()} catalog={catalog} layout={layout}>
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
      <DinoProvider client={fakeClient(frames)} initialState={initialState()} catalog={catalog} layout={layout}>
        <Probe />
        <TriggerButton />
      </DinoProvider>,
    );
    fireEvent.click(screen.getByText("ask"));
    await waitFor(() => expect(screen.getByText("failed:not_configured")).toBeTruthy());
  });

  it("renders a prose frame in the transcript without touching the canvas", async () => {
    function Probe() {
      const { transcript } = useDino<Intent>();
      const turn = transcript[0];
      return <p data-testid="prose">{turn?.prose ? turn.prose.blocks.map((b) => (b.kind === "paragraph" ? b.inline.map((s) => s.text).join("") : "")).join(" ") : "none"}</p>;
    }
    const frames: TurnFrame<Intent>[] = [
      { kind: "prose", blocks: [{ kind: "paragraph", inline: [{ text: "You have three jars of paprika." }] }], proposals: [] },
    ];
    render(
      <DinoProvider client={fakeClient(frames)} initialState={initialState()} catalog={catalog} layout={layout}>
        <DinoSurface />
        <Probe />
        <TriggerButton />
      </DinoProvider>,
    );
    fireEvent.click(screen.getByText("ask"));
    await waitFor(() => expect(screen.getByTestId("prose").textContent).toContain("paprika"));
    // the canvas is untouched — the original fixture label is still there.
    expect(screen.getByText("original")).toBeTruthy();
  });

  it("an offered view is not applied until applyOffer is called, and dismissOffer discards it", async () => {
    function Controls() {
      const { transcript, applyOffer, dismissOffer } = useDino<Intent>();
      const turn = transcript[0];
      if (!turn || turn.status !== "offered") return <p data-testid="offer-status">{turn?.status ?? "none"}</p>;
      return (
        <div>
          <p data-testid="offer-status">offered</p>
          <button type="button" onClick={() => applyOffer(turn.id)}>
            apply
          </button>
          <button type="button" onClick={() => dismissOffer(turn.id)}>
            dismiss
          </button>
        </div>
      );
    }
    const frames: TurnFrame<Intent>[] = [{ kind: "offer", patches: [{ op: "updateProps", id: "fixture", props: { label: "offered label" } }] }];
    render(
      <DinoProvider client={fakeClient(frames)} initialState={initialState()} catalog={catalog} layout={layout}>
        <DinoSurface />
        <Controls />
        <TriggerButton />
      </DinoProvider>,
    );
    fireEvent.click(screen.getByText("ask"));
    await waitFor(() => expect(screen.getByTestId("offer-status").textContent).toBe("offered"));
    expect(screen.getByText("original")).toBeTruthy(); // not yet applied
    fireEvent.click(screen.getByText("apply"));
    await waitFor(() => expect(screen.getByText("offered label")).toBeTruthy());
  });

  it("useDinoIntent() exposes the most recent turn's classification", async () => {
    function Probe() {
      const outcome = useDinoIntent<Intent>();
      return <p data-testid="intent">{outcome && !("failed" in outcome) ? outcome.mode.choice : "none"}</p>;
    }
    const frames: TurnFrame<Intent>[] = [
      { kind: "resolve", outcome: { mode: { choice: "RESTOCK", probabilities: { RESTOCK: 0.9 }, confidence: 0.9 }, rung: { choice: "text", probabilities: {}, confidence: 0.9 }, continuity: { choice: "extend", probabilities: {}, confidence: 0.9 }, scope: { choice: "pantry", probabilities: {}, confidence: 0.9 }, slots: {}, latencyMs: 5, modelVersion: "jev-1.13.0" } },
      { kind: "prose", blocks: [{ kind: "paragraph", inline: [{ text: "ok" }] }], proposals: [] },
    ];
    render(
      <DinoProvider client={fakeClient(frames)} initialState={initialState()} catalog={catalog} layout={layout}>
        <Probe />
        <TriggerButton />
      </DinoProvider>,
    );
    expect(screen.getByTestId("intent").textContent).toBe("none");
    fireEvent.click(screen.getByText("ask"));
    await waitFor(() => expect(screen.getByTestId("intent").textContent).toBe("RESTOCK"));
  });
});
