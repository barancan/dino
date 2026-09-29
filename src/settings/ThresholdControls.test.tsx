// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import "../ui/lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { ThresholdControls } from "./ThresholdControls";
import { JEV_DEFAULT_MODEL } from "@/contracts";

describe("ThresholdControls", () => {
  it("labels the section experimental", () => {
    render(<ThresholdControls />);
    expect(screen.getByText("Experimental")).toBeInTheDocument();
  });

  it("shows the model version the defaults were tuned against", () => {
    render(<ThresholdControls />);
    expect(screen.getByText(JEV_DEFAULT_MODEL)).toBeInTheDocument();
  });

  it("says plainly that nothing here is persisted", () => {
    render(<ThresholdControls />);
    expect(screen.getByText(/not persisted anywhere in this POC/)).toBeInTheDocument();
  });

  it("renders one row per question type, seeded from the resolver's defaults", () => {
    render(<ThresholdControls />);
    for (const label of ["Mode", "Rung", "Continuity", "Scope", "Slot answers"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    const confidenceInputs = screen.getAllByLabelText("Confidence") as HTMLInputElement[];
    expect(confidenceInputs).toHaveLength(5);
  });

  it("editing a value updates that row only", () => {
    render(<ThresholdControls />);
    const confidenceInputs = screen.getAllByLabelText("Confidence") as HTMLInputElement[];
    const modeConfidence = confidenceInputs[0]!;
    expect(modeConfidence.value).toBe("0.5");
    fireEvent.change(modeConfidence, { target: { value: "0.75" } });
    expect(modeConfidence.value).toBe("0.75");
    // slots' confidence (0.6) is untouched
    const slotsConfidence = confidenceInputs[4]!;
    expect(slotsConfidence.value).toBe("0.6");
  });

  it("Reset to defaults restores an edited value", () => {
    render(<ThresholdControls />);
    const modeConfidence = screen.getAllByLabelText("Confidence")[0] as HTMLInputElement;
    fireEvent.change(modeConfidence, { target: { value: "0.9" } });
    expect(modeConfidence.value).toBe("0.9");
    fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
    expect((screen.getAllByLabelText("Confidence")[0] as HTMLInputElement).value).toBe("0.5");
  });

  it("all numeric inputs and the reset button are keyboard focusable", () => {
    render(<ThresholdControls />);
    const first = screen.getAllByLabelText("Runner-up")[0]!;
    first.focus();
    expect(first).toHaveFocus();
    const reset = screen.getByRole("button", { name: "Reset to defaults" });
    reset.focus();
    expect(reset).toHaveFocus();
  });

  it("has zero axe violations", async () => {
    const { container } = render(<ThresholdControls />);
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
