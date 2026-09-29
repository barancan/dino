import {
  TypeSafeClient,
  type EntryType,
  type Fetch,
  type Questions,
  type RequestOptions,
  type SystemOneResult,
} from "@typesafe-ai/sdk";
import { JEV_DEFAULT_MODEL } from "@/contracts/provider";

/** Narrow surface the resolver actually calls — makes it trivial to hand
 *  `resolveIntent` a fake in tests without constructing a real TypeSafeClient
 *  or touching the network at all. */
export type SystemOneCaller = (
  request: { state: EntryType; questions: Questions; model: string },
  options?: RequestOptions,
) => Promise<SystemOneResult<Questions>>;

/**
 * Server-side only. `dangerouslyAllowBrowser` stays false — this function must
 * never be called from anywhere that ships to a browser bundle.
 *
 * The SDK's own default retry policy (maxRetries: 2, honoring retry-after) is
 * explicitly turned OFF here (maxRetries: 0). ADR 0002's whole point is that a
 * 429/timeout must surface, not be silently absorbed — an internal retry that
 * quietly succeeds on the second attempt hides the same signal a model
 * fallback would, just one layer down. One attempt, visible outcome. A caller
 * that wants its own retry policy can build one on top of the typed
 * IntentFailure this resolver returns.
 */
export function createJevCaller(apiKey: string, options?: { baseURL?: string; fetch?: Fetch }): SystemOneCaller {
  const client = new TypeSafeClient({
    apiKey,
    dangerouslyAllowBrowser: false,
    retry: { maxRetries: 0 },
    ...(options?.baseURL ? { baseURL: options.baseURL } : {}),
    ...(options?.fetch ? { fetch: options.fetch } : {}),
  });
  return (request, requestOptions) => client.systemOne(request, requestOptions);
}

/**
 * Never "jev-latest" — aliases move and confidence thresholds are tuned per
 * version (ADR 0002, Docs/02-research.md §2 "Aliases move under you"). Reads
 * the pinned version from the connection's non-secret settings
 * (`ConnectionStatus.settings.model`), falling back to the frozen default.
 * Anything that looks like the floating alias is refused outright, even if it
 * somehow ends up in settings.
 */
export function resolveModelVersion(settings: Record<string, unknown>): string {
  const configured = settings.model;
  if (typeof configured === "string" && configured.trim() !== "" && configured !== "jev-latest") {
    return configured;
  }
  return JEV_DEFAULT_MODEL;
}
