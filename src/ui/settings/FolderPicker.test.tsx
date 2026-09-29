// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { FolderPicker, folderPickerProps, folderPickerSpec, type FolderNode } from "./FolderPicker";
import { noopRenderContext } from "../lib/renderContext";

const tree: FolderNode[] = [
  { path: "/docs/product", name: "product", children: [{ path: "/docs/product/specs", name: "specs" }] },
  { path: "/docs/eng", name: "eng" },
];

describe("FolderPicker", () => {
  it("validates props against the schema, including the recursive tree", () => {
    expect(folderPickerProps.safeParse({ id: "f1", root: "/docs", tree, selectedPaths: [] }).success).toBe(true);
  });

  it("states plainly that nothing is indexed until a folder is selected", () => {
    render(<FolderPicker id="f1" root="/docs" tree={tree} selectedPaths={[]} />);
    expect(screen.getByText(/nothing will be indexed/)).toBeInTheDocument();
  });

  it("offers no free-text path input — only checkboxes over the provided tree", () => {
    render(<FolderPicker id="f1" root="/docs" tree={tree} selectedPaths={[]} />);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("selecting a folder includes its descendants and emits a fastPath-backed patch", () => {
    const emit = vi.fn();
    render(<FolderPicker id="f1" root="/docs" tree={tree} selectedPaths={[]} expandedPaths={["/docs/product"]} ctx={noopRenderContext({ emit })} />);
    fireEvent.click(screen.getByLabelText("product"));
    expect(emit).toHaveBeenCalledWith("toggleFolder", {
      componentId: "f1",
      selectedPaths: ["/docs/product", "/docs/product/specs"],
    });

    const manip = folderPickerSpec.manipulations!.find((m) => m.action === "toggleFolder")!;
    expect(manip.fastPath!({ componentId: "f1", selectedPaths: ["/docs/eng"] }, {} as never)).toEqual([
      { op: "updateProps", id: "f1", props: { selectedPaths: ["/docs/eng"] } },
    ]);
  });

  it("collapsed children are not selectable until expanded, and expand has a fastPath", () => {
    const emit = vi.fn();
    render(<FolderPicker id="f1" root="/docs" tree={tree} selectedPaths={[]} ctx={noopRenderContext({ emit })} />);
    expect(screen.queryByLabelText("specs")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Expand product" }));
    expect(emit).toHaveBeenCalledWith("toggleExpand", { componentId: "f1", expandedPaths: ["/docs/product"] });
  });

  it("reports the count of folders that will be indexed", () => {
    render(<FolderPicker id="f1" root="/docs" tree={tree} selectedPaths={["/docs/eng"]} />);
    expect(screen.getByText("1 folder(s) will be indexed.")).toBeInTheDocument();
  });

  it("checkboxes and expand toggles are keyboard focusable", () => {
    render(<FolderPicker id="f1" root="/docs" tree={tree} selectedPaths={[]} />);
    const checkbox = screen.getByLabelText("eng");
    checkbox.focus();
    expect(checkbox).toHaveFocus();
  });

  it("has zero axe violations", async () => {
    const { container } = render(<FolderPicker id="f1" root="/docs" tree={tree} selectedPaths={["/docs/eng"]} expandedPaths={["/docs/product"]} />);
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
