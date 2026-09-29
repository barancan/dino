// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { EvidencePanel, evidencePanelProps, evidencePanelSpec, type Excerpt } from "./EvidencePanel";
import { noopRenderContext } from "../lib/renderContext";

const excerpts: Excerpt[] = [
  { id: "x1", snippet: "The Nordic pilot slipped due to a staffing gap.", source: { packId: "docs", recordId: "note-1", label: "Weekly notes" }, relevance: 0.8 },
  { id: "x2", snippet: "DINO-142 blocked on export bundling.", source: { packId: "linear", recordId: "iss-142", label: "DINO-142" } },
];

describe("EvidencePanel", () => {
  it("validates props against the schema", () => {
    expect(evidencePanelProps.safeParse({ id: "e1", caption: "Evidence", excerpts }).success).toBe(true);
  });

  it("renders each excerpt with its source link", () => {
    render(<EvidencePanel id="e1" caption="Evidence" excerpts={excerpts} />);
    expect(screen.getByText(/Nordic pilot slipped/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Weekly notes" })).toBeInTheDocument();
  });

  it("relevance is shown as a labelled percentage, not color alone", () => {
    render(<EvidencePanel id="e1" caption="Evidence" excerpts={excerpts} />);
    expect(screen.getByText("80% relevant")).toBeInTheDocument();
  });

  it("selecting an excerpt emits select with a fastPath that updates its own props", () => {
    const emit = vi.fn();
    render(<EvidencePanel id="e1" caption="Evidence" excerpts={excerpts} ctx={noopRenderContext({ emit })} />);
    fireEvent.click(screen.getByLabelText(/Nordic pilot slipped/));
    expect(emit).toHaveBeenCalledWith("select", { componentId: "e1", selectedIds: ["x1"] });

    const manip = evidencePanelSpec.manipulations!.find((m) => m.action === "select")!;
    expect(manip.fastPath!({ componentId: "e1", selectedIds: ["x1"] }, {} as never)).toEqual([
      { op: "updateProps", id: "e1", props: { selectedIds: ["x1"] } },
    ]);
  });

  it("viewSource fastPath marks the active source in the data layer", () => {
    const manip = evidencePanelSpec.manipulations!.find((m) => m.action === "viewSource")!;
    expect(manip.fastPath!({ sourceRef: { packId: "docs", recordId: "note-1", label: "Weekly notes" } }, {} as never)).toEqual([
      { op: "updateData", path: "/ui/activeSourceId", value: "note-1" },
    ]);
  });

  it("checkboxes are labelled and keyboard focusable", () => {
    render(<EvidencePanel id="e1" caption="Evidence" excerpts={excerpts} />);
    const checkbox = screen.getAllByRole("checkbox")[0]!;
    checkbox.focus();
    expect(checkbox).toHaveFocus();
  });

  it("has zero axe violations", async () => {
    const { container } = render(<EvidencePanel id="e1" caption="Evidence" excerpts={excerpts} />);
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
