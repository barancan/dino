import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { DegradedState } from "./DegradedState";

afterEach(cleanup);

describe("DegradedState", () => {
  it("renders a designed, legible state for not_configured — not a blank screen", () => {
    render(<DegradedState reason="not_configured" />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText(/Not connected yet/)).toBeTruthy();
  });

  it("shows the detail when given one", () => {
    render(<DegradedState reason="refused" detail="policy declined" />);
    expect(screen.getByText("policy declined")).toBeTruthy();
  });

  it("has copy for every TurnFailureReason", () => {
    const reasons = [
      "not_configured",
      "rate_limited",
      "timeout",
      "invalid_response",
      "network",
      "provider_unreachable",
      "refused",
      "truncated",
      "no_tool_call",
      "tool_budget_exhausted",
      "rung_restricted",
    ] as const;
    for (const reason of reasons) {
      const { unmount } = render(<DegradedState reason={reason} />);
      expect(screen.getByRole("alert")).toBeTruthy();
      unmount();
    }
  });
});
