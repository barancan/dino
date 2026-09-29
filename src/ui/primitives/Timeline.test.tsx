// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { Timeline, timelineProps, timelineSpec, type TimelineEvent } from "./Timeline";
import { noopRenderContext } from "../lib/renderContext";

const events: TimelineEvent[] = [
  { id: "e1", at: "2026-09-27T10:00:00Z", title: "Opened", actor: "Priya" },
  { id: "e2", at: "2026-09-28T10:00:00Z", title: "Moved to In Review", detail: "Reviewer requested changes.", status: "warning" },
];

describe("Timeline", () => {
  it("validates props against the schema", () => {
    expect(timelineProps.safeParse({ id: "t1", caption: "History", events }).success).toBe(true);
  });

  it("renders events as an ordered list with relative times", () => {
    render(<Timeline id="t1" caption="History" events={events} now="2026-09-29T10:00:00Z" subject="DINO-142" />);
    expect(screen.getByRole("list", { name: "History" })).toBeInTheDocument();
    expect(screen.getByText("Opened")).toBeInTheDocument();
    expect(screen.getByText("2 days ago")).toBeInTheDocument();
  });

  it("selecting an event emits selectEvent with a fastPath that updates its own props", () => {
    const emit = vi.fn();
    const reportInteraction = vi.fn();
    render(<Timeline id="t1" caption="History" events={events} ctx={noopRenderContext({ emit, reportInteraction })} />);
    fireEvent.click(screen.getByRole("button", { name: /Opened/ }));
    expect(emit).toHaveBeenCalledWith("selectEvent", { componentId: "t1", eventId: "e1" });
    expect(reportInteraction).toHaveBeenCalledWith("selecting");

    const manip = timelineSpec.manipulations!.find((m) => m.action === "selectEvent")!;
    expect(manip.fastPath!({ componentId: "t1", eventId: "e1" }, {} as never)).toEqual([
      { op: "updateProps", id: "t1", props: { selectedEventId: "e1" } },
    ]);
  });

  it("expands event detail with the show-detail toggle", () => {
    const emit = vi.fn();
    render(<Timeline id="t1" caption="History" events={events} ctx={noopRenderContext({ emit })} />);
    const toggle = screen.getByRole("button", { name: "Show detail" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(emit).toHaveBeenCalledWith("expand", { componentId: "t1", expandedIds: ["e2"] });
  });

  it("event and detail controls are native, focusable buttons", () => {
    render(<Timeline id="t1" caption="History" events={events} />);
    const eventButton = screen.getByRole("button", { name: /Opened/ });
    eventButton.focus();
    expect(eventButton).toHaveFocus();
  });

  it("has zero axe violations", async () => {
    const { container } = render(<Timeline id="t1" caption="History" events={events} subject="DINO-142" />);
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
