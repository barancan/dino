import {
  APIConnectionError,
  APITimeoutError,
  APIUserAbortError,
  AuthenticationError,
  InternalServerError,
  PermissionDeniedError,
  RateLimitError,
} from "@typesafe-ai/sdk";
import type { IntentFailure } from "../../contracts/intent";

/** Thrown by answers.ts when a 2xx response doesn't shape up the way our
 *  own contracts require. Distinct from every SDK error class, which all
 *  mean "the HTTP exchange itself went wrong" — this means "it succeeded,
 *  and the body still isn't something we can trust." */
export class ResponseValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResponseValidationError";
  }
}

/**
 * Maps every way a Jev call can go wrong onto the five-value IntentFailure
 * enum (`../../contracts/intent.ts`). None of them retry, and none of them
 * substitute a default intent (ADR 0002) — every branch returns, nothing
 * here calls another model or model version.
 *
 * Moved verbatim from `feature/poc-implementation`'s `src/resolver/errors.ts`.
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

  // Any other non-2xx from the server. A 5xx is a transport-adjacent
  // failure — bucketed with "network" rather than invented as a sixth
  // reason.
  if (err instanceof InternalServerError) {
    return { failed: true, reason: "network", latencyMs, detail: err.message };
  }

  // Connection-level failure (DNS, TLS, a dropped body) that isn't a
  // timeout, and a caller-initiated abort.
  if (err instanceof APIConnectionError || err instanceof APIUserAbortError) {
    return { failed: true, reason: "network", latencyMs, detail: err.message };
  }

  // Every other APIError subclass we didn't special-case means the server
  // rejected the shape of our own request — bucketed as invalid_response.
  const message = err instanceof Error ? err.message : String(err);
  return { failed: true, reason: "invalid_response", latencyMs, detail: message };
}
