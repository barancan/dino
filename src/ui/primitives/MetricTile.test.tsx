// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { MetricTile, metricTileProps, metricTileSpec } from "./MetricTile";
import { noopRenderContext } from "../lib/renderContext";

describe("MetricTile", () => {
  it("validates props against the schema", () => {
    expect(metricTileProps.safeParse({ id: "m1", label: "Open bugs", value: 12 }).success).toBe(true);
  });

  it("renders the headline value and a signed delta as text", () => {
    render(<MetricTile id="m1" label="Open bugs" value={12} delta={{ value: -4, sinceLabel: "vs last week" }} />);
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("-4")).toBeInTheDocument();
    expect(screen.getByText("vs last week")).toBeInTheDocument();
  });

  it("gives a sparkline a real text summary rather than relying on the SVG alone", () => {
    render(<MetricTile id="m1" label="Velocity" value={34} sparkline={[10, 12, 9, 15, 20]} />);
    expect(screen.getByText(/Trend: rising, from 10 to 20 over 5 points/)).toBeInTheDocument();
  });

  it("clicking the tile emits drill with a fastPath that updates its own props", () => {
    const emit = vi.fn();
    const reportInteraction = vi.fn();
    render(<MetricTile id="m1" label="Open bugs" value={12} ctx={noopRenderContext({ emit, reportInteraction })} />);
    fireEvent.click(screen.getByRole("button"));
    expect(emit).toHaveBeenCalledWith("drill", { componentId: "m1", selected: true });
    expect(reportInteraction).toHaveBeenCalledWith("selecting");

    const manip = metricTileSpec.manipulations!.find((m) => m.action === "drill")!;
    expect(manip.fastPath!({ componentId: "m1", selected: true }, {} as never)).toEqual([
      { op: "updateProps", id: "m1", props: { selected: true } },
    ]);
  });

  it("the tile is a native, keyboard-focusable button exposing pressed state", () => {
    render(<MetricTile id="m1" label="Open bugs" value={12} selected />);
    const button = screen.getByRole("button");
    expect(button).toHaveAttribute("aria-pressed", "true");
    button.focus();
    expect(button).toHaveFocus();
  });

  it("has zero axe violations", async () => {
    const { container } = render(
      <MetricTile id="m1" label="Open bugs" value={12} delta={{ value: 3 }} status="warning" sparkline={[1, 2, 3]} />,
    );
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
