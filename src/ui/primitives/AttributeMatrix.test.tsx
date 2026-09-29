// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { AttributeMatrix, attributeMatrixProps, attributeMatrixSpec, type AttributeMatrixRow } from "./AttributeMatrix";
import { noopRenderContext } from "../lib/renderContext";

const columns = [
  { key: "open", label: "Open", numeric: true },
  { key: "health", label: "Health" },
];
const rows: AttributeMatrixRow[] = [
  { id: "a", label: "Growth", values: { open: 12, health: "At risk" }, cellStatus: { health: "warning" } },
  { id: "b", label: "Platform", values: { open: 3, health: "Healthy" }, cellStatus: { health: "good" } },
];

describe("AttributeMatrix", () => {
  it("validates props against the schema", () => {
    expect(attributeMatrixProps.safeParse({ id: "m1", caption: "Teams", rowLabel: "Team", columns, rows }).success).toBe(true);
  });

  it("renders a numeric value as text even when heat-shaded", () => {
    render(<AttributeMatrix id="m1" caption="Teams" rowLabel="Team" columns={columns} rows={rows} />);
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("renders status cells with icon + label, never color alone", () => {
    render(<AttributeMatrix id="m1" caption="Teams" rowLabel="Team" columns={columns} rows={rows} />);
    expect(screen.getByText("At risk")).toBeInTheDocument();
  });

  it("selecting a row emits selectRow with a fastPath that updates its own props", () => {
    const emit = vi.fn();
    render(<AttributeMatrix id="m1" caption="Teams" rowLabel="Team" columns={columns} rows={rows} ctx={noopRenderContext({ emit })} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Growth for comparison" }));
    expect(emit).toHaveBeenCalledWith("selectRow", { componentId: "m1", selectedRowIds: ["a"] });

    const manip = attributeMatrixSpec.manipulations!.find((m) => m.action === "selectRow")!;
    expect(manip.fastPath!({ componentId: "m1", selectedRowIds: ["a"] }, {} as never)).toEqual([
      { op: "updateProps", id: "m1", props: { selectedRowIds: ["a"] } },
    ]);
  });

  it("renders the empty state when there are no rows", () => {
    render(<AttributeMatrix id="m1" caption="Teams" rowLabel="Team" columns={columns} rows={[]} />);
    expect(screen.getByRole("status")).toHaveTextContent("Nothing to compare yet");
  });

  it("row checkboxes are keyboard focusable", () => {
    render(<AttributeMatrix id="m1" caption="Teams" rowLabel="Team" columns={columns} rows={rows} />);
    const checkbox = screen.getAllByRole("checkbox")[0]!;
    checkbox.focus();
    expect(checkbox).toHaveFocus();
  });

  it("has zero axe violations", async () => {
    const { container } = render(<AttributeMatrix id="m1" caption="Teams" rowLabel="Team" columns={columns} rows={rows} />);
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
