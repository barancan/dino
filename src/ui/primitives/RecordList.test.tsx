// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { RecordList, recordListProps, recordListSpec, type RecordListRecord } from "./RecordList";
import { noopRenderContext } from "../lib/renderContext";

const records: RecordListRecord[] = [
  { id: "1", primary: "DINO-142", secondary: "Fix export bundling", badges: [{ label: "In review", status: "warning" }] },
  { id: "2", primary: "DINO-150", secondary: "Add folder picker", changed: true },
  { id: "3", primary: "DINO-101", secondary: "Old spike", deleted: true },
];

describe("RecordList", () => {
  it("validates props against the schema", () => {
    expect(recordListProps.safeParse({ id: "r1", caption: "Issues", records }).success).toBe(true);
    expect(recordListProps.safeParse({ id: "r1", records }).success).toBe(false); // caption required
  });

  it("renders an accessible table with a caption naming it", () => {
    render(<RecordList id="r1" caption="Issues assigned to you" records={records} />);
    expect(screen.getByRole("table", { name: "Issues assigned to you" })).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(records.length + 1); // + header row
  });

  it("renders the empty state instead of an empty table", () => {
    render(<RecordList id="r1" caption="Issues" records={[]} emptyState={{ title: "All clear" }} />);
    expect(screen.getByRole("status")).toHaveTextContent("All clear");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("never removes a deleted record from the DOM — flags it instead", () => {
    render(<RecordList id="r1" caption="Issues" records={records} />);
    expect(screen.getByText("DINO-101")).toBeInTheDocument();
    expect(screen.getByText("(removed upstream)")).toBeInTheDocument();
  });

  it("emits select and reports interaction when a row checkbox is toggled", () => {
    const emit = vi.fn();
    const reportInteraction = vi.fn();
    render(
      <RecordList
        id="r1"
        caption="Issues"
        records={records}
        selectable="multi"
        ctx={noopRenderContext({ emit, reportInteraction })}
      />,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Select DINO-142" }));
    expect(emit).toHaveBeenCalledWith("select", { componentId: "r1", selectedIds: ["1"] });
    expect(reportInteraction).toHaveBeenCalledWith("selecting");
  });

  it("emits activate when a record's name is clicked, with a fastPath that focuses it", () => {
    const emit = vi.fn();
    render(<RecordList id="r1" caption="Issues" records={records} ctx={noopRenderContext({ emit })} />);
    fireEvent.click(screen.getByRole("button", { name: "DINO-142" }));
    expect(emit).toHaveBeenCalledWith("activate", { componentId: "r1", recordId: "1" });

    const manip = recordListSpec.manipulations!.find((m) => m.action === "activate")!;
    expect(manip.fastPath!({ componentId: "r1", recordId: "1" }, {} as never)).toEqual([
      { op: "updateData", path: "/ui/focusedRecordId", value: "1" },
    ]);
  });

  it("sort fastPath updates this component's own props directly", () => {
    const manip = recordListSpec.manipulations!.find((m) => m.action === "sort")!;
    expect(manip.fastPath!({ componentId: "r1", column: "primary", direction: "desc" }, {} as never)).toEqual([
      { op: "updateProps", id: "r1", props: { sortBy: "primary", sortDirection: "desc" } },
    ]);
  });

  it("selection checkboxes and the activate button are native, focusable controls", () => {
    render(<RecordList id="r1" caption="Issues" records={records} selectable="multi" />);
    const checkbox = screen.getAllByRole("checkbox")[0]!;
    checkbox.focus();
    expect(checkbox).toHaveFocus();
    const activateButton = screen.getByRole("button", { name: "DINO-142" });
    activateButton.focus();
    expect(activateButton).toHaveFocus();
  });

  it("has zero axe violations, selectable and not", async () => {
    const { container: plain } = render(<RecordList id="r1" caption="Issues" records={records} />);
    expect((await axe.run(plain)).violations).toEqual([]);
    const { container: selectable } = render(<RecordList id="r2" caption="Issues" records={records} selectable="multi" />);
    expect((await axe.run(selectable)).violations).toEqual([]);
  });
});
