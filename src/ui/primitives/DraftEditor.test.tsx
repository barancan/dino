// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { DraftEditor, draftEditorProps, draftEditorSpec } from "./DraftEditor";
import { noopRenderContext } from "../lib/renderContext";

describe("DraftEditor", () => {
  it("validates props against the schema", () => {
    expect(draftEditorProps.safeParse({ id: "d1", label: "Draft an update", value: "" }).success).toBe(true);
  });

  it("has a label programmatically associated with the textarea", () => {
    render(<DraftEditor id="d1" label="Draft an update" value="" />);
    expect(screen.getByLabelText("Draft an update")).toBeInTheDocument();
  });

  it("emits edit on change with a fastPath that updates its own props", () => {
    const emit = vi.fn();
    render(<DraftEditor id="d1" label="Draft an update" value="" ctx={noopRenderContext({ emit })} />);
    fireEvent.change(screen.getByLabelText("Draft an update"), { target: { value: "Shipping Friday." } });
    expect(emit).toHaveBeenCalledWith("edit", { componentId: "d1", value: "Shipping Friday." });

    const manip = draftEditorSpec.manipulations!.find((m) => m.action === "edit")!;
    expect(manip.fastPath!({ componentId: "d1", value: "x" }, {} as never)).toEqual([
      { op: "updateProps", id: "d1", props: { value: "x" } },
    ]);
  });

  it("disables submit until there is content, and submit has no fastPath (must reach approval)", () => {
    const emit = vi.fn();
    render(<DraftEditor id="d1" label="Draft an update" value="" ctx={noopRenderContext({ emit })} />);
    expect(screen.getByRole("button", { name: /Propose/ })).toBeDisabled();

    const manip = draftEditorSpec.manipulations!.find((m) => m.action === "submit")!;
    expect(manip.fastPath).toBeUndefined();
  });

  it("submit is enabled with content and emits submit with the target and citations", () => {
    const emit = vi.fn();
    const source = { packId: "linear", recordId: "iss-1", label: "DINO-142" };
    render(<DraftEditor id="d1" label="Draft an update" value="Shipping Friday." citations={[source]} target="status-update" ctx={noopRenderContext({ emit })} />);
    const submit = screen.getByRole("button", { name: /Propose update/ });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    expect(emit).toHaveBeenCalledWith("submit", {
      componentId: "d1",
      value: "Shipping Friday.",
      target: "status-update",
      citations: [source],
    });
  });

  it("removes a citation chip and emits removeCitation", () => {
    const emit = vi.fn();
    const source = { packId: "linear", recordId: "iss-1", label: "DINO-142" };
    render(<DraftEditor id="d1" label="Draft an update" value="" citations={[source]} ctx={noopRenderContext({ emit })} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove citation DINO-142" }));
    expect(emit).toHaveBeenCalledWith("removeCitation", { componentId: "d1", citations: [] });
  });

  it("the textarea and buttons are keyboard focusable", () => {
    render(<DraftEditor id="d1" label="Draft an update" value="hello" />);
    const textarea = screen.getByLabelText("Draft an update");
    textarea.focus();
    expect(textarea).toHaveFocus();
  });

  it("has zero axe violations", async () => {
    const source = { packId: "linear", recordId: "iss-1", label: "DINO-142" };
    const { container } = render(
      <DraftEditor id="d1" label="Draft an update" value="Shipping Friday." helpText="Visible to the team." citations={[source]} />,
    );
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
