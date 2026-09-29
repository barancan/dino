import { describe, expect, it } from "vitest";
// The test FILE lives under src/resolver so vitest's include glob
// (src/**/*.test.ts — see vitest.config.ts) picks it up; it still exercises
// the actual owned route file via a relative import.
import { POST } from "../../app/api/resolve/route";

function post(body: unknown): Request {
  return new Request("http://localhost/api/resolve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/resolve", () => {
  it("returns 200 with a typed not_configured IntentFailure for a well-formed utterance — no live Typesafe key exists yet", async () => {
    const response = await POST(
      post({ event: { kind: "utterance", text: "hi", at: "t" }, state: null, recentIntents: [] }),
    );
    expect(response.status).toBe(200);
    const outcome = await response.json();
    expect(outcome).toMatchObject({ failed: true, reason: "not_configured" });
  });

  it("accepts a manipulation InputEvent and returns the same typed outcome shape", async () => {
    const response = await POST(
      post({
        event: { kind: "manipulation", componentId: "a", action: "expand", payload: {}, at: "t" },
        state: null,
        recentIntents: [],
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ failed: true, reason: "not_configured" });
  });

  it("accepts an ambient InputEvent and returns the same typed outcome shape", async () => {
    const response = await POST(
      post({ event: { kind: "ambient", trigger: "cold-start", at: "t" }, state: null, recentIntents: [] }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ failed: true, reason: "not_configured" });
  });

  it("returns 400 for a request body that isn't valid JSON", async () => {
    const response = await POST(
      new Request("http://localhost/api/resolve", { method: "POST", body: "not json" }),
    );
    expect(response.status).toBe(400);
  });

  it("returns 400 for a well-formed JSON body that doesn't satisfy the request schema", async () => {
    const response = await POST(post({ event: { kind: "not-a-real-kind" }, state: null }));
    expect(response.status).toBe(400);
  });
});
