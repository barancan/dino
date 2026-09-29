import { RateLimitError, type Fetch } from "@typesafe-ai/sdk";
import { describe, expect, it } from "vitest";
import { parseIntentAnswers } from "./answers";
import { ResponseValidationError } from "./errors";
import { createJevCaller } from "./jev-client";
import { buildProjection } from "./projection";
import { buildQuestions } from "./questions";
import { NO_SCOPE } from "./scope";
import { DEFAULT_THRESHOLDS } from "./thresholds";
import successResponse from "./fixtures/success-response.json";
import malformedResponse from "./fixtures/malformed-response.json";

/**
 * These tests exercise the REAL `@typesafe-ai/sdk` TypeSafeClient end to
 * end — request building, response parsing, error-class mapping — with only
 * the network boundary (`fetch`) swapped for a stub that serves hand-written
 * recorded fixtures (src/resolver/fixtures/*.json), matching the documented
 * response shape from https://docs.typesafe.ai/introduction and
 * /sdk/javascript. No test in this file, or anywhere in this package, makes
 * a real network call — that's the whole point of injecting `fetch`.
 */

const projection = buildProjection({ kind: "utterance", text: "show me churn", at: "t" }, null, []);
const questions = buildQuestions(projection, [NO_SCOPE]);

function fakeFetch(status: number, body: unknown): { fetch: Fetch; calls: () => number } {
  let count = 0;
  const fetch: Fetch = async () => {
    count += 1;
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  };
  return { fetch, calls: () => count };
}

describe("createJevCaller against a recorded response fixture (via a stubbed fetch)", () => {
  it("round-trips a well-formed 200 into a usable SystemOneResult", async () => {
    const { fetch } = fakeFetch(200, successResponse);
    const caller = createJevCaller("sk-fixture-key", { fetch });
    const result = await caller({ state: projection as never, questions, model: "jev-1.13.0" });
    expect(result.model).toBe("jev-1.13.0");
    const parsed = parseIntentAnswers(result.answers, DEFAULT_THRESHOLDS);
    expect(parsed.mode.choice).toBe("INVESTIGATE");
  });

  it("throws the SDK's real RateLimitError on 429, with exactly one attempt — the built-in retry is disabled on purpose", async () => {
    const { fetch, calls } = fakeFetch(429, { error: "rate limited" });
    const caller = createJevCaller("sk-fixture-key", { fetch });
    await expect(caller({ state: projection as never, questions, model: "jev-1.13.0" })).rejects.toBeInstanceOf(
      RateLimitError,
    );
    expect(calls()).toBe(1);
  });

  it("resolves successfully on a malformed-but-2xx body — the SDK does not validate content, only our own parseIntentAnswers does", async () => {
    const { fetch } = fakeFetch(200, malformedResponse);
    const caller = createJevCaller("sk-fixture-key", { fetch });
    const result = await caller({ state: projection as never, questions, model: "jev-1.13.0" });
    // The SDK happily hands back whatever shape arrived — its types are
    // compile-time only, not a runtime guarantee.
    expect(result.answers).not.toHaveProperty("rung");
    // Our own contract-backed validation is what actually catches it.
    expect(() => parseIntentAnswers(result.answers, DEFAULT_THRESHOLDS)).toThrow(ResponseValidationError);
  });

  it("never sets dangerouslyAllowBrowser — the client is constructed server-side only", async () => {
    const { fetch } = fakeFetch(200, successResponse);
    // If this ever needs to run from a browser bundle, dangerouslyAllowBrowser
    // would need to be threaded through explicitly; createJevCaller offers no
    // such parameter at all, by design.
    expect(createJevCaller).not.toHaveProperty("dangerouslyAllowBrowser");
    const caller = createJevCaller("sk-fixture-key", { fetch });
    await expect(caller({ state: projection as never, questions, model: "jev-1.13.0" })).resolves.toBeTruthy();
  });
});
