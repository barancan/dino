// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { CohortSplit, cohortSplitProps, cohortSplitSpec } from "./CohortSplit";
import { noopRenderContext } from "../lib/renderContext";

const base = {
  id: "c1",
  caption: "Retention by cohort",
  boundary: "Signed up before vs after the pricing change",
  metricLabel: "30-day retention",
  leftLabel: "Before",
  rightLabel: "After",
  leftValue: 62,
  rightValue: 48,
  leftCount: 120,
  rightCount: 95,
};

describe("CohortSplit", () => {
  it("validates props against the schema", () => {
    expect(cohortSplitProps.safeParse(base).success).toBe(true);
  });

  it("renders both cohort values as direct text labels", () => {
    render(<CohortSplit {...base} />);
    expect(screen.getByText("62")).toBeInTheDocument();
    expect(screen.getByText("48")).toBeInTheDocument();
    expect(screen.getByText(base.boundary)).toBeInTheDocument();
  });

  it("selecting a side emits selectSide with a fastPath that updates its own props", () => {
    const emit = vi.fn();
    render(<CohortSplit {...base} ctx={noopRenderContext({ emit })} />);
    fireEvent.click(screen.getByRole("button", { name: /Before/ }));
    expect(emit).toHaveBeenCalledWith("selectSide", { componentId: "c1", selectedSide: "left" });

    const manip = cohortSplitSpec.manipulations!.find((m) => m.action === "selectSide")!;
    expect(manip.fastPath!({ componentId: "c1", selectedSide: "left" }, {} as never)).toEqual([
      { op: "updateProps", id: "c1", props: { selectedSide: "left" } },
    ]);
  });

  it("toggles selection off when the same side is clicked again", () => {
    const emit = vi.fn();
    render(<CohortSplit {...base} selectedSide="left" ctx={noopRenderContext({ emit })} />);
    fireEvent.click(screen.getByRole("button", { name: /Before/ }));
    expect(emit).toHaveBeenCalledWith("selectSide", { componentId: "c1", selectedSide: null });
  });

  it("cohort buttons are keyboard focusable and expose pressed state", () => {
    render(<CohortSplit {...base} selectedSide="right" />);
    const rightButton = screen.getByRole("button", { name: /After/ });
    expect(rightButton).toHaveAttribute("aria-pressed", "true");
    rightButton.focus();
    expect(rightButton).toHaveFocus();
  });

  it("has zero axe violations", async () => {
    const { container } = render(<CohortSplit {...base} />);
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
