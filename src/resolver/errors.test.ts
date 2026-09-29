import {
  APIConnectionError,
  APIError,
  APITimeoutError,
  APIUserAbortError,
} from "@typesafe-ai/sdk";
import { describe, expect, it } from "vitest";
import { mapErrorToFailure, ResponseValidationError } from "./errors";

describe("mapErrorToFailure", () => {
  it("maps a 429 to rate_limited", () => {
    const err = APIError.fromResponse(429, { error: "rate limited" }, new Headers());
    const failure = mapErrorToFailure(err, 42);
    expect(failure).toMatchObject({ failed: true, reason: "rate_limited", latencyMs: 42 });
  });

  it("maps a timeout to timeout", () => {
    const err = new APITimeoutError(10_000);
    const failure = mapErrorToFailure(err, 10_050);
    expect(failure).toMatchObject({ failed: true, reason: "timeout", latencyMs: 10_050 });
  });

  it("maps 401 and 403 to not_configured — a rejected credential is functionally unconfigured", () => {
    const unauthorized = APIError.fromResponse(401, { error: "bad key" }, new Headers());
    const forbidden = APIError.fromResponse(403, { error: "forbidden" }, new Headers());
    expect(mapErrorToFailure(unauthorized, 5).reason).toBe("not_configured");
    expect(mapErrorToFailure(forbidden, 5).reason).toBe("not_configured");
  });

  it("maps a 500 and a connection failure to network", () => {
    const serverError = APIError.fromResponse(500, { error: "boom" }, new Headers());
    const connectionError = new APIConnectionError("fetch failed");
    const abort = new APIUserAbortError();
    expect(mapErrorToFailure(serverError, 5).reason).toBe("network");
    expect(mapErrorToFailure(connectionError, 5).reason).toBe("network");
    expect(mapErrorToFailure(abort, 5).reason).toBe("network");
  });

  it("maps our own response-shape validation failure to invalid_response", () => {
    const err = new ResponseValidationError("mode answer malformed");
    const failure = mapErrorToFailure(err, 5);
    expect(failure).toMatchObject({ reason: "invalid_response", detail: "mode answer malformed" });
  });

  it("maps an unrecognized 4xx (our own request rejected outright) to invalid_response", () => {
    const badRequest = APIError.fromResponse(400, { error: "bad request" }, new Headers());
    expect(mapErrorToFailure(badRequest, 5).reason).toBe("invalid_response");
  });

  it("never rethrows and never produces a fifth, unlisted reason for an arbitrary unknown error", () => {
    const failure = mapErrorToFailure(new Error("something odd"), 5);
    expect(["rate_limited", "timeout", "invalid_response", "network", "not_configured"]).toContain(
      failure.reason,
    );
  });
});
