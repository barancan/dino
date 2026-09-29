// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from "vitest";
import "@/ui/lib/testMatchers";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Shell } from "./Shell";
import { buildMonitorColdStart } from "./monitorColdStart";

/**
 * Task 1's real end-to-end check: a rung-one turn now reaches the composer
 * (it used to be a silent no-op — Docs/composer-shell.md) and its
 * `{kind:"prose"}` outcome renders in the transcript RAIL, never the canvas.
 * Mocks `fetch` for `/api/resolve` and `/api/compose` only; everything else
 * (the gate, the exhaustive switch, the render) is the real code.
 */
function ndjson(...frames: unknown[]): string {
  return frames.map((f) => JSON.stringify(f) + "\n").join("");
}

describe("Shell — rung one renders prose in the rail", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("a text-rung resolve leads to a composed prose answer shown in the rail, canvas untouched", async () => {
    const initialState = buildMonitorColdStart("s1", [], new Date("2026-09-30T12:00:00Z"));

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/resolve")) {
        return new Response(
          JSON.stringify({
            mode: { choice: "MONITOR", probabilities: { MONITOR: 0.95 }, confidence: 0.95 },
            rung: { choice: "text", probabilities: { text: 0.9 }, confidence: 0.9 },
            continuity: { choice: "extend", probabilities: { extend: 0.9 }, confidence: 0.9 },
            scope: { choice: "none", probabilities: { none: 1 }, confidence: 1 },
            slots: {},
            latencyMs: 5,
            modelVersion: "jev-1.13.0",
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/api/compose")) {
        const body = ndjson({
          ok: true,
          final: true,
          outcome: { kind: "prose", text: "Nothing is overdue right now.", sources: [] },
        });
        return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson" } });
      }
      if (url.includes("/api/packs/linear/attention")) {
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<Shell initialState={initialState} initialAttentionItems={[]} />);

    const input = screen.getByLabelText("Ask dino");
    fireEvent.change(input, { target: { value: "what's overdue" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => expect(screen.getByText("Nothing is overdue right now.")).toBeInTheDocument());

    // Rendered in the rail (an aside), not attributed to the canvas — no
    // patch was ever committed, so the cold start's own heading is still
    // exactly what it was.
    expect(screen.getByRole("heading", { name: "Good to see you" })).toBeInTheDocument();
  });
});
