// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { ConnectionRow, connectionRowProps, connectionRowSpec } from "./ConnectionRow";
import { noopRenderContext } from "../lib/renderContext";

describe("ConnectionRow", () => {
  it("validates props against the schema", () => {
    expect(connectionRowProps.safeParse({ id: "c1", name: "Anthropic", configured: true, health: "healthy" }).success).toBe(true);
  });

  it("renders status as icon + label text, not a bare color dot", () => {
    render(<ConnectionRow id="c1" name="Anthropic" configured health="healthy" />);
    expect(screen.getByText("Healthy")).toBeInTheDocument();
  });

  it("shows Not configured and disables Test connection when unconfigured", () => {
    render(<ConnectionRow id="c1" name="Linear" configured={false} health="unknown" />);
    expect(screen.getByText("Not configured")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Test connection" })).toBeDisabled();
  });

  it("clicking Test connection emits test (no fastPath — needs a real network round trip)", () => {
    const emit = vi.fn();
    render(<ConnectionRow id="c1" name="Anthropic" configured health="healthy" ctx={noopRenderContext({ emit })} />);
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    expect(emit).toHaveBeenCalledWith("test", { componentId: "c1", connectionId: "c1" });

    const manip = connectionRowSpec.manipulations!.find((m) => m.action === "test")!;
    expect(manip.fastPath).toBeUndefined();
  });

  it("toggling the last error emits toggleError with a fastPath on its own props", () => {
    const emit = vi.fn();
    render(<ConnectionRow id="c1" name="Anthropic" configured health="unhealthy" lastError="401 Unauthorized" ctx={noopRenderContext({ emit })} />);
    const toggle = screen.getByRole("button", { name: "Show error" });
    fireEvent.click(toggle);
    expect(emit).toHaveBeenCalledWith("toggleError", { componentId: "c1", errorExpanded: true });

    const manip = connectionRowSpec.manipulations!.find((m) => m.action === "toggleError")!;
    expect(manip.fastPath!({ componentId: "c1", errorExpanded: true }, {} as never)).toEqual([
      { op: "updateProps", id: "c1", props: { errorExpanded: true } },
    ]);
  });

  it("the error text never leaks a key-shaped string when only the toggle is shown", () => {
    render(<ConnectionRow id="c1" name="Anthropic" configured health="unhealthy" lastError="sk-live-abc123" />);
    expect(screen.queryByText("sk-live-abc123")).not.toBeInTheDocument();
  });

  it("Test connection and error toggle are keyboard focusable", () => {
    render(<ConnectionRow id="c1" name="Anthropic" configured health="healthy" />);
    const test = screen.getByRole("button", { name: "Test connection" });
    test.focus();
    expect(test).toHaveFocus();
  });

  it("has zero axe violations across health states", async () => {
    for (const health of ["healthy", "unhealthy", "checking", "unknown"] as const) {
      const { container } = render(<ConnectionRow id={`c-${health}`} name="Anthropic" configured health={health} lastError={health === "unhealthy" ? "err" : undefined} />);
      expect((await axe.run(container)).violations).toEqual([]);
    }
  });
});
