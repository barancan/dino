// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { DeltaList, deltaListProps, deltaListSpec, type DeltaItem } from "./DeltaList";
import { noopRenderContext } from "../lib/renderContext";

const items: DeltaItem[] = [
  { id: "a", label: "Open bugs", delta: 3, detail: "3 new bugs filed since Monday.", since: "2026-09-28T10:00:00Z", status: "warning" },
  { id: "b", label: "Cycle velocity", delta: -2, since: "2026-09-27T10:00:00Z" },
  { id: "c", label: "Docs indexed", delta: 0, since: "2026-09-29T09:00:00Z" },
];

describe("DeltaList", () => {
  it("validates props against the schema", () => {
    expect(deltaListProps.safeParse({ id: "d1", caption: "Since yesterday", items }).success).toBe(true);
  });

  it("renders a signed delta as text, never color alone", () => {
    render(<DeltaList id="d1" caption="Since yesterday" items={items} now="2026-09-29T12:00:00Z" />);
    expect(screen.getByText("+3")).toBeInTheDocument();
    expect(screen.getByText("-2")).toBeInTheDocument();
    expect(screen.getByText("±0")).toBeInTheDocument();
  });

  it("renders the empty state when there are no changes", () => {
    render(<DeltaList id="d1" caption="Since yesterday" items={[]} />);
    expect(screen.getByRole("status")).toHaveTextContent("No changes to report");
  });

  it("toggles disclosure detail and emits expand with a fastPath that updates its own props", () => {
    const emit = vi.fn();
    const reportInteraction = vi.fn();
    render(<DeltaList id="d1" caption="Since yesterday" items={items} ctx={noopRenderContext({ emit, reportInteraction })} />);
    const toggle = screen.getByRole("button", { name: /Open bugs/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(emit).toHaveBeenCalledWith("expand", { componentId: "d1", expandedIds: ["a"] });
    expect(reportInteraction).toHaveBeenCalledWith("selecting");

    const manip = deltaListSpec.manipulations!.find((m) => m.action === "expand")!;
    expect(manip.fastPath!({ componentId: "d1", expandedIds: ["a"] }, {} as never)).toEqual([
      { op: "updateProps", id: "d1", props: { expandedIds: ["a"] } },
    ]);
  });

  it("the disclosure toggle is a native, keyboard-operable button", () => {
    render(<DeltaList id="d1" caption="Since yesterday" items={items} />);
    const toggle = screen.getByRole("button", { name: /Open bugs/ });
    expect(toggle.tagName).toBe("BUTTON");
    toggle.focus();
    expect(toggle).toHaveFocus();
  });

  it("has zero axe violations", async () => {
    const { container } = render(<DeltaList id="d1" caption="Since yesterday" items={items} />);
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
