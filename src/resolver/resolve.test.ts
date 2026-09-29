import { RateLimitError } from "@typesafe-ai/sdk";
import { describe, expect, it } from "vitest";
import { isIntentFailure, type InputEvent } from "@/contracts/intent";
import { createFixtureCredentialStore } from "./credential-store.fixture";
import { resolveIntent } from "./resolve";
import type { ResolverLogEntry } from "./log";
import successResponse from "./fixtures/success-response.json";

const utterance: InputEvent = { kind: "utterance", text: "show me churn this month", at: "t" };
const manipulation: InputEvent = {
  kind: "manipulation",
  componentId: "a",
  action: "expand",
  payload: {},
  at: "t",
};
const ambient: InputEvent = { kind: "ambient", trigger: "cold-start", at: "t" };

describe("resolveIntent", () => {
  it("returns not_configured, never touching the caller, when typesafe has no secret", async () => {
    const unconfigured = createFixtureCredentialStore();
    let callerInvoked = false;
    const outcome = await resolveIntent(utterance, null, [], {
      credentialStore: unconfigured,
      caller: async () => {
        callerInvoked = true;
        return successResponse as never;
      },
    });
    expect(isIntentFailure(outcome)).toBe(true);
    if (isIntentFailure(outcome)) expect(outcome.reason).toBe("not_configured");
    expect(callerInvoked).toBe(false);
  });

  it.each([
    ["utterance", utterance],
    ["manipulation", manipulation],
    ["ambient", ambient],
  ] as const)("resolves a %s InputEvent into a well-formed IntentResult from a recorded fixture", async (_kind, event) => {
    const store = createFixtureCredentialStore({ typesafe: { secret: "sk-fixture-key" } });
    const outcome = await resolveIntent(event, null, [], {
      credentialStore: store,
      caller: async () => successResponse as never,
      now: () => 0,
    });
    expect(isIntentFailure(outcome)).toBe(false);
    if (!isIntentFailure(outcome)) {
      expect(outcome.mode.choice).toBe("INVESTIGATE");
      expect(outcome.modelVersion).toBe("jev-1.13.0");
      expect(typeof outcome.latencyMs).toBe("number");
    }
  });

  it("pins the model version from connection settings rather than the vendor's floating alias", async () => {
    const store = createFixtureCredentialStore({
      typesafe: { secret: "sk-fixture-key", settings: { model: "jev-latest" } },
    });
    let requestedModel: string | undefined;
    await resolveIntent(utterance, null, [], {
      credentialStore: store,
      caller: async (request) => {
        requestedModel = request.model;
        return successResponse as never;
      },
    });
    expect(requestedModel).toBe("jev-1.13.0");
  });

  it("uses a pinned version from settings when it isn't the floating alias", async () => {
    const store = createFixtureCredentialStore({
      typesafe: { secret: "sk-fixture-key", settings: { model: "jev-1.14.0" } },
    });
    let requestedModel: string | undefined;
    await resolveIntent(utterance, null, [], {
      credentialStore: store,
      caller: async (request) => {
        requestedModel = request.model;
        return successResponse as never;
      },
    });
    expect(requestedModel).toBe("jev-1.14.0");
  });

  it("returns a typed rate_limited IntentFailure — never a retry, never a substituted intent — on 429", async () => {
    const store = createFixtureCredentialStore({ typesafe: { secret: "sk-fixture-key" } });
    let calls = 0;
    const outcome = await resolveIntent(utterance, null, [], {
      credentialStore: store,
      caller: async () => {
        calls += 1;
        throw new RateLimitError(429, { error: "rate limited" }, new Headers());
      },
    });
    expect(calls).toBe(1); // exactly one attempt — no retry into anything
    expect(isIntentFailure(outcome)).toBe(true);
    if (isIntentFailure(outcome)) expect(outcome.reason).toBe("rate_limited");
  });

  it("records latencyMs and modelVersion on every call, success and failure, and never logs projection text or raw answers", async () => {
    const secretUtterance = "the password is hunter2, please don't tell anyone";
    const store = createFixtureCredentialStore({ typesafe: { secret: "sk-fixture-key" } });
    const entries: ResolverLogEntry[] = [];

    await resolveIntent({ kind: "utterance", text: secretUtterance, at: "t" }, null, [], {
      credentialStore: store,
      caller: async () => successResponse as never,
      log: (entry) => entries.push(entry),
    });
    await resolveIntent({ kind: "utterance", text: secretUtterance, at: "t" }, null, [], {
      credentialStore: store,
      caller: async () => {
        throw new RateLimitError(429, {}, new Headers());
      },
      log: (entry) => entries.push(entry),
    });

    expect(entries).toHaveLength(2);
    for (const entry of entries) {
      expect(typeof entry.latencyMs).toBe("number");
      expect(typeof entry.modelVersion).toBe("string");
      expect(JSON.stringify(entry)).not.toContain("hunter2");
      expect(JSON.stringify(entry)).not.toContain(secretUtterance);
    }
    expect(entries[1]?.outcome).toBe("failure");
    expect(entries[1]?.failureReason).toBe("rate_limited");
  });
});
