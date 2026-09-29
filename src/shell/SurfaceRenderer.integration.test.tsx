// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import "@/ui/lib/testMatchers";
import { useCallback, useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { catalog } from "@/ui";
import { createCatalogValidator } from "@/composer";
import { createHistory, commit, type SurfaceHistory } from "@/surface";
import type { AttentionItem, DataRecord } from "@/contracts/pack";
import type { ComponentId } from "@/contracts/surface";
import { SurfaceRenderer } from "./SurfaceRenderer";
import { buildMonitorColdStart } from "./monitorColdStart";
import { dispatchManipulation } from "./manipulate";

/**
 * This is the closest thing to "actually run the app and confirm it boots
 * and renders" that a test file can assert: the REAL cold-start builder,
 * the REAL Tier 1 catalog (RecordList/MetricTile/Prose, not fixtures), the
 * REAL surface engine's `commit`, and the REAL `dispatchManipulation` — end
 * to end, minus only the browser and the network. `Shell.tsx` wires the
 * same pieces this test wires by hand.
 */
const validator = createCatalogValidator(catalog);

function record(id: string): DataRecord {
  return {
    id,
    packId: "linear",
    kind: "issue",
    title: `Ship the thing ${id}`,
    updatedAt: "2026-09-28T00:00:00Z",
    fields: { stateName: "In Progress" },
    source: { packId: "linear", recordId: id, label: `DINO-${id}`, href: `https://linear.app/issue/${id}` },
  };
}

function attentionItem(id: string): AttentionItem {
  return { record: record(id), rules: ["assigned"], rank: 10, since: "2026-09-25T00:00:00Z" };
}

function Harness() {
  const [history, setHistory] = useState<SurfaceHistory>(() =>
    createHistory(buildMonitorColdStart("s1", [attentionItem("1"), attentionItem("2")], new Date("2026-09-30T12:00:00Z"))),
  );

  const makeContext = useCallback(
    (componentId: ComponentId) => ({
      reportInteraction: () => {},
      emit: (action: string, payload: unknown) => {
        const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
        const result = dispatchManipulation(componentId, action, record, history.state, catalog, () => "t");
        if (result.kind === "fastPath") {
          setHistory((h) => {
            const next = commit(h, result.patches, validator);
            return next.ok ? next.history : h;
          });
        }
      },
    }),
    [history.state],
  );

  return (
    <>
      <SurfaceRenderer state={history.state} catalog={catalog} makeContext={makeContext} />
      {/* Test-only readout — nothing in Shell.tsx renders this. It exists so
       *  a DOM-level test can observe the fastPath's actual effect on
       *  `data` (an `updateData` write), not just that a click fired. */}
      <output data-testid="debug-focused">{typeof history.state.data.ui === "object" ? JSON.stringify(history.state.data.ui) : ""}</output>
    </>
  );
}

describe("MONITOR cold start, rendered end to end", () => {
  it("never renders blank — the heading, the attention queue and status tiles are all present", () => {
    render(<Harness />);
    expect(screen.getByRole("heading", { name: "Good to see you" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "What needs you" })).toBeInTheDocument();
    expect(screen.getByText("Ship the thing 1")).toBeInTheDocument();
    expect(screen.getByText("Ship the thing 2")).toBeInTheDocument();
    expect(screen.getByText("Needs you")).toBeInTheDocument(); // MetricTile label
  });

  it("a click patches the canvas with no network round trip — RecordList's activate fastPath", () => {
    render(<Harness />);
    expect(screen.getByTestId("debug-focused")).toHaveTextContent("");
    fireEvent.click(screen.getByRole("button", { name: "Ship the thing 1" }));
    expect(screen.getByTestId("debug-focused")).toHaveTextContent('"focusedRecordId":"1"');
  });

  it("a MetricTile click toggles selected via fastPath, without touching the attention queue", () => {
    render(<Harness />);
    const tile = screen.getByRole("button", { name: /Needs you/ });
    expect(tile).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(tile);
    expect(tile).toHaveAttribute("aria-pressed", "true");
  });
});
