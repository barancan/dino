import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { ProposalCard } from "./ProposalCard";

afterEach(cleanup);

/**
 * Level 2 of M3's "done when" (Docs/06-runtime-design.md): "a ProposalCard
 * rendered from a stubbed proposal shows summary and both buttons."
 */
describe("ProposalCard", () => {
  it("shows the summary and both Approve/Reject buttons while proposed", () => {
    render(
      <ProposalCard
        id="prop_1"
        actionName="adjust_stock"
        summary="Change Paprika by -1"
        status="proposed"
        proposedAt="2026-10-01T09:00:00Z"
        reversible={true}
        now="2026-10-01T09:00:05Z"
      />,
    );
    expect(screen.getByText("Change Paprika by -1")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();
  });

  it("calls onApprove/onReject, never mutating anything itself", () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    render(
      <ProposalCard
        id="prop_1"
        actionName="adjust_stock"
        summary="Change Paprika by -1"
        status="proposed"
        proposedAt="2026-10-01T09:00:00Z"
        reversible={true}
        onApprove={onApprove}
        onReject={onReject}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onApprove).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(onReject).toHaveBeenCalledTimes(1);
  });

  it("hides the Approve/Reject buttons once decided, and shows a failure detail", () => {
    render(
      <ProposalCard
        id="prop_1"
        actionName="adjust_stock"
        summary="Change Paprika by -1"
        status="failed"
        proposedAt="2026-10-01T09:00:00Z"
        reversible={true}
        detail="no pantry item with id &quot;nope&quot;"
      />,
    );
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("no pantry item");
  });

  it("shows reversible/not-reversible", () => {
    const { unmount } = render(
      <ProposalCard id="p" actionName="a" summary="s" status="proposed" proposedAt="2026-10-01T09:00:00Z" reversible={true} now="2026-10-01T09:00:00Z" />,
    );
    expect(screen.getByText(/reversible/).textContent).toContain("reversible");
    unmount();
    render(
      <ProposalCard id="p" actionName="a" summary="s" status="proposed" proposedAt="2026-10-01T09:00:00Z" reversible={false} now="2026-10-01T09:00:00Z" />,
    );
    expect(screen.getByText(/not reversible/)).toBeTruthy();
  });
});
