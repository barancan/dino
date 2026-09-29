// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { Prose, proseProps, proseSpec, type ProseBlock } from "./Prose";
import { noopRenderContext } from "../lib/renderContext";

const blocks: ProseBlock[] = [
  { kind: "heading", level: 2, text: "Cycle 14 status" },
  {
    kind: "paragraph",
    inline: [
      { text: "3 issues are blocking the release, " },
      { text: "up from 1 last week", strong: true, source: { packId: "linear", recordId: "iss-1", label: "DINO-142" } },
      { text: "." },
    ],
  },
  { kind: "list", items: [[{ text: "DINO-142" }], [{ text: "DINO-150" }]] },
];

describe("Prose", () => {
  it("validates props against the schema", () => {
    expect(proseProps.safeParse({ blocks }).success).toBe(true);
    expect(proseProps.safeParse({ blocks: [] }).success).toBe(false);
  });

  it("renders headings, paragraphs and lists", () => {
    render(<Prose blocks={blocks} />);
    expect(screen.getByRole("heading", { level: 2, name: "Cycle 14 status" })).toBeInTheDocument();
    expect(screen.getByText(/blocking the release/)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("emits citeSource and reports interaction on citation click", () => {
    const emit = vi.fn();
    const reportInteraction = vi.fn();
    render(<Prose blocks={blocks} ctx={noopRenderContext({ emit, reportInteraction })} />);
    fireEvent.click(screen.getByRole("button", { name: /Show source: DINO-142/ }));
    expect(emit).toHaveBeenCalledWith("citeSource", { sourceRef: expect.objectContaining({ recordId: "iss-1" }) });
    expect(reportInteraction).toHaveBeenCalledWith("selecting");
  });

  it("citeSource fastPath applies a direct patch without a resolver round trip", () => {
    const manip = proseSpec.manipulations!.find((m) => m.action === "citeSource")!;
    const patches = manip.fastPath!({ sourceRef: { packId: "linear", recordId: "iss-1", label: "DINO-142" } }, {} as never);
    expect(patches).toEqual([{ op: "updateData", path: "/ui/activeSourceId", value: "iss-1" }]);
  });

  it("citation button is a native, focusable, keyboard-operable control", () => {
    const emit = vi.fn();
    render(<Prose blocks={blocks} ctx={noopRenderContext({ emit })} />);
    const button = screen.getByRole("button", { name: /Show source/ });
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("tabindex")).not.toBe("-1");
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button); // the DOM's own activation for Enter/Space on <button>
    expect(emit).toHaveBeenCalled();
  });

  it("has zero axe violations", async () => {
    const { container } = render(<Prose blocks={blocks} />);
    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });
});
