// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { ModelPicker, modelPickerProps, modelPickerSpec, type ModelOption } from "./ModelPicker";
import { noopRenderContext } from "../lib/renderContext";

const options: ModelOption[] = [
  { id: "claude-opus-5", label: "Claude Opus 5", contextWindow: 200_000, relativeCost: "high", isDefault: true },
  { id: "claude-haiku-4-5", label: "Claude Haiku 4.5", contextWindow: 200_000, relativeCost: "low" },
];

describe("ModelPicker", () => {
  it("validates props against the schema", () => {
    expect(modelPickerProps.safeParse({ id: "p1", label: "Model", options, selectedId: "claude-opus-5" }).success).toBe(true);
  });

  it("is a native select — the user never types a model id", () => {
    render(<ModelPicker id="p1" label="Model for Anthropic" options={options} selectedId="claude-opus-5" />);
    const select = screen.getByLabelText("Model for Anthropic");
    expect(select.tagName).toBe("SELECT");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("shows context window and relative cost for the selected option", () => {
    render(<ModelPicker id="p1" label="Model for Anthropic" options={options} selectedId="claude-opus-5" />);
    expect(screen.getByText(/Context window: 200,000 tokens/)).toBeInTheDocument();
    expect(screen.getByText(/Relative cost: \$\$\$/)).toBeInTheDocument();
  });

  it("changing the selection emits select with a fastPath that updates its own props", () => {
    const emit = vi.fn();
    render(<ModelPicker id="p1" label="Model for Anthropic" options={options} selectedId="claude-opus-5" ctx={noopRenderContext({ emit })} />);
    fireEvent.change(screen.getByLabelText("Model for Anthropic"), { target: { value: "claude-haiku-4-5" } });
    expect(emit).toHaveBeenCalledWith("select", { componentId: "p1", selectedId: "claude-haiku-4-5" });

    const manip = modelPickerSpec.manipulations!.find((m) => m.action === "select")!;
    expect(manip.fastPath!({ componentId: "p1", selectedId: "claude-haiku-4-5" }, {} as never)).toEqual([
      { op: "updateProps", id: "p1", props: { selectedId: "claude-haiku-4-5" } },
    ]);
  });

  it("the select is keyboard focusable", () => {
    render(<ModelPicker id="p1" label="Model for Anthropic" options={options} selectedId="claude-opus-5" />);
    const select = screen.getByLabelText("Model for Anthropic");
    select.focus();
    expect(select).toHaveFocus();
  });

  it("has zero axe violations", async () => {
    const { container } = render(<ModelPicker id="p1" label="Model for Anthropic" options={options} selectedId="claude-opus-5" helpText="Used for surface composition." />);
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
