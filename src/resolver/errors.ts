import {
  APIConnectionError,
  APITimeoutError,
  APIUserAbortError,
  AuthenticationError,
  InternalServerError,
  PermissionDeniedError,
  RateLimitError,
} from "@typesafe-ai/sdk";
import type { IntentFailure } from "@/contracts/intent";

/** Thrown by answers.ts when a 2xx response doesn't shape up the way our own
 *  contracts require. Distinct from every SDK error class, which all mean
 *  "the HTTP exchange itself went wrong" — this means "it succeeded, and the
 *  body still isn't something we can trust." */
export class ResponseValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResponseValidationError";
  }
}

/**
 * Maps every way a Jev call can go wrong onto the five-value IntentFailure
 * enum (src/contracts/intent.ts). The enum is deliberately smaller than the
 * SDK's error taxonomy, so several mappings here are judgment calls, not
 * mechanical translations — documented individually below and in
 * Docs/resolver.md. None of them retry, and none of them substitute a
 * default intent (ADR 0002) — every branch returns, nothing here calls
 * another model or model version.
 */
export function mapErrorToFailure(err: unknown, latencyMs: number): IntentFailure {
  // 429. The direct, unambiguous case this whole ADR exists for.
  if (err instanceof RateLimitError) {
    return { failed: true, reason: "rate_limited", latencyMs, detail: err.message };
  }

  // The attempt timed out before a full response arrived.
  if (err instanceof APITimeoutError) {
    return { failed: true, reason: "timeout", latencyMs, detail: err.message };
  }

  // 401/403: the key Jev received was rejected. Treated as "not_configured"
  // rather than "network" — a bad or revoked credential means this
  // connection isn't usable, which is the same user-facing situation as no
  // credential at all, and routes to the same visible degraded state.
  if (err instanceof AuthenticationError || err instanceof PermissionDeniedError) {
    return { failed: true, reason: "not_configured", latencyMs, detail: err.message };
  }

  // A response arrived and passed our own shape validation, but its content
  // still didn't hold together (see answers.ts).
  if (err instanceof ResponseValidationError) {
    return { failed: true, reason: "invalid_response", latencyMs, detail: err.message };
  }

  // Any other non-2xx from the server (400/404/422/5xx and anything else
  // APIError.fromResponse produces). A 5xx is a transport-adjacent failure —
  // bucketed with "network" rather than invented as a sixth reason. A 4xx we
  // didn't already special-case above indicates our own request was
  // malformed in a way the server rejected outright, which is closer in
  // kind to "the response we got back isn't one we can use" than to a
  // connectivity problem — bucketed as "invalid_response".
  if (err instanceof InternalServerError) {
    return { failed: true, reason: "network", latencyMs, detail: err.message };
  }

  // Connection-level failure (DNS, TLS, a dropped body) that isn't a timeout,
  // and a caller-initiated abort, which has no dedicated reason in the
  // contract and is closest in kind to "never got a usable response".
  if (err instanceof APIConnectionError || err instanceof APIUserAbortError) {
    return { failed: true, reason: "network", latencyMs, detail: err.message };
  }

  // Every other APIError subclass we didn't special-case (BadRequestError,
  // NotFoundError, UnprocessableEntityError, or a status the SDK didn't map
  // to a named subclass) means the server rejected the shape of our own
  // request or the object it embodies — bucketed as invalid_response.
  const message = err instanceof Error ? err.message : String(err);
  return { failed: true, reason: "invalid_response", latencyMs, detail: message };
}
