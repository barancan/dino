import { describe, expect, it } from "vitest";
// Lives under src/composer so vitest's include glob (src/**/*.test.ts) picks
// it up, exactly like src/resolver/route.test.ts does for /api/resolve —
// still exercises the actual owned route file via a relative import.
import { POST } from "../../app/api/compose/route";

function intentResult(mode: string) {
  return {
    mode: { choice: mode, probabilities: { [mode]: 0.9 }, confidence: 0.9 },
    rung: { choice: "card", probabilities: { card: 0.8 }, confidence: 0.8 },
    continuity: { choice: "extend", probabilities: { extend: 0.9 }, confidence: 0.9 },
    scope: { choice: "none", probabilities: { none: 1 }, confidence: 1 },
    slots: {},
    latencyMs: 5,
    modelVersion: "jev-1.13.0",
  };
}

function post(body: unknown): Request {
  return new Request("http://localhost/api/compose", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function readNdjson(response: Response): Promise<unknown[]> {
  const text = await response.text();
  return text
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as unknown);
}

describe("POST /api/compose", () => {
  it("returns a typed unsupported_mode frame for any mode other than MONITOR — the vertical slice's scope (ADR 0008)", async () => {
    const response = await POST(post({ intent: intentResult("COMPARE"), state: null }));
    expect(response.status).toBe(200);
    const frames = await readNdjson(response);
    expect(frames).toEqual([{ ok: false, reason: "unsupported_mode", detail: expect.stringContaining("MONITOR") }]);
  });

  it("returns a typed not_configured frame for MONITOR when no composer provider has a key — no live key exists in this worktree", async () => {
    const response = await POST(post({ intent: intentResult("MONITOR"), state: null }));
    expect(response.status).toBe(200);
    const frames = await readNdjson(response);
    expect(frames).toEqual([{ ok: false, reason: "not_configured", detail: expect.any(String) }]);
  });

  it("returns 400 for a request body that isn't valid JSON", async () => {
    const response = await POST(new Request("http://localhost/api/compose", { method: "POST", body: "not json" }));
    expect(response.status).toBe(400);
  });

  it("returns 400 for a well-formed JSON body that doesn't satisfy the request schema", async () => {
    const response = await POST(post({ intent: { mode: "not-a-classification" }, state: null }));
    expect(response.status).toBe(400);
  });
});
