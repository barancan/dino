// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { SourceTrace, sourceTraceProps, sourceTraceSpec, type SourceTraceStep } from "./SourceTrace";
import { noopRenderContext } from "../lib/renderContext";

const chain: SourceTraceStep[] = [
  { id: "s1", label: "Summed 14 issue estimates", source: { packId: "linear", recordId: "cyc-14", label: "Cycle 14" } },
];

describe("SourceTrace", () => {
  it("validates props against the schema, requiring at least one chain step", () => {
    expect(sourceTraceProps.safeParse({ id: "t1", valueLabel: "Cycle health: 82%", chain }).success).toBe(true);
    expect(sourceTraceProps.safeParse({ id: "t1", valueLabel: "x", chain: [] }).success).toBe(false);
  });

  it("toggles the chain disclosure and emits expand with a fastPath on its own props", () => {
    const emit = vi.fn();
    render(<SourceTrace id="t1" valueLabel="Cycle health: 82%" chain={chain} ctx={noopRenderContext({ emit })} />);
    const toggle = screen.getByRole("button", { name: /Cycle health: 82%/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(emit).toHaveBeenCalledWith("expand", { componentId: "t1", expanded: true });

    const manip = sourceTraceSpec.manipulations!.find((m) => m.action === "expand")!;
    expect(manip.fastPath!({ componentId: "t1", expanded: true }, {} as never)).toEqual([
      { op: "updateProps", id: "t1", props: { expanded: true } },
    ]);
  });

  it("clicking a chain source emits viewSource", () => {
    const emit = vi.fn();
    render(<SourceTrace id="t1" valueLabel="Cycle health: 82%" chain={chain} expanded ctx={noopRenderContext({ emit })} />);
    fireEvent.click(screen.getByRole("button", { name: "Cycle 14" }));
    expect(emit).toHaveBeenCalledWith("viewSource", { sourceRef: expect.objectContaining({ recordId: "cyc-14" }) });
  });

  it("the disclosure toggle is a native, keyboard-focusable button", () => {
    render(<SourceTrace id="t1" valueLabel="Cycle health: 82%" chain={chain} />);
    const toggle = screen.getByRole("button", { name: /Cycle health/ });
    toggle.focus();
    expect(toggle).toHaveFocus();
  });

  it("has zero axe violations", async () => {
    const { container } = render(<SourceTrace id="t1" valueLabel="Cycle health: 82%" chain={chain} expanded />);
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
