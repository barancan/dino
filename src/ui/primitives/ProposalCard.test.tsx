// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { ProposalCard, proposalCardProps, proposalCardSpec } from "./ProposalCard";
import { noopRenderContext } from "../lib/renderContext";

const base = {
  id: "p1",
  actionId: "assign-priya",
  summary: "Assign DINO-142 to Priya and set priority High",
  proposedAt: "2026-09-29T09:00:00Z",
  status: "proposed" as const,
};

describe("ProposalCard", () => {
  it("validates props against the schema", () => {
    expect(proposalCardProps.safeParse(base).success).toBe(true);
  });

  it("shows Approve/Reject only while proposed", () => {
    render(<ProposalCard {...base} now="2026-09-29T09:05:00Z" />);
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject" })).toBeInTheDocument();
  });

  it("hides the approval controls once decided", () => {
    render(<ProposalCard {...base} status="approved" />);
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    expect(screen.getByText("Approved")).toBeInTheDocument();
  });

  it("approve emits with an optimistic-only fastPath — it never bypasses the human decision", () => {
    const emit = vi.fn();
    const reportInteraction = vi.fn();
    render(<ProposalCard {...base} ctx={noopRenderContext({ emit, reportInteraction })} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(emit).toHaveBeenCalledWith("approve", { componentId: "p1", actionId: "assign-priya", status: "approved" });
    expect(reportInteraction).toHaveBeenCalledWith("selecting");

    const manip = proposalCardSpec.manipulations!.find((m) => m.action === "approve")!;
    expect(manip.fastPath!({ componentId: "p1" }, {} as never)).toEqual([
      { op: "updateProps", id: "p1", props: { status: "approved" } },
    ]);
  });

  it("reject emits and renders the rejected proposal rather than discarding it", () => {
    const emit = vi.fn();
    const { rerender } = render(<ProposalCard {...base} ctx={noopRenderContext({ emit })} />);
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(emit).toHaveBeenCalledWith("reject", { componentId: "p1", actionId: "assign-priya", status: "rejected" });
    rerender(<ProposalCard {...base} status="rejected" />);
    expect(screen.getByText(base.summary)).toBeInTheDocument();
    expect(screen.getByText("Rejected")).toBeInTheDocument();
  });

  it("shows a failure message as an alert", () => {
    render(<ProposalCard {...base} status="failed" errorMessage="Linear API returned 403" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Linear API returned 403");
  });

  it("Approve/Reject are native, keyboard-focusable buttons", () => {
    render(<ProposalCard {...base} />);
    const approve = screen.getByRole("button", { name: "Approve" });
    approve.focus();
    expect(approve).toHaveFocus();
  });

  it("has zero axe violations in every status", async () => {
    for (const status of ["proposed", "approved", "rejected", "executed", "failed"] as const) {
      const { container } = render(<ProposalCard {...base} status={status} errorMessage={status === "failed" ? "err" : undefined} />);
      expect((await axe.run(container)).violations).toEqual([]);
    }
  });
});
