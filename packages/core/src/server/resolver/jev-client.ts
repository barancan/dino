import {
  TypeSafeClient,
  type EntryType,
  type Fetch,
  type Questions,
  type RequestOptions,
  type SystemOneResult,
} from "@typesafe-ai/sdk";

/** Never "jev-latest" — aliases move and confidence thresholds are tuned
 *  per version (ADR 0002). */
export const JEV_DEFAULT_MODEL = "jev-1.13.0";

/** Narrow surface the resolver actually calls — makes it trivial to hand
 *  `resolveIntent` a fake in tests without constructing a real
 *  `TypeSafeClient` or touching the network at all. */
export type SystemOneCaller = (
  request: { state: EntryType; questions: Questions; model: string },
  options?: RequestOptions,
) => Promise<SystemOneResult<Questions>>;

/**
 * Server-side only. `dangerouslyAllowBrowser` stays false — this function
 * must never be called from anywhere that ships to a browser bundle (this
 * whole module lives under `@dino/core/server`, whose `"browser": null`
 * export condition enforces that at bundle time).
 *
 * The SDK's own default retry policy is explicitly turned OFF
 * (`maxRetries: 0`). ADR 0002's whole point is that a 429/timeout must
 * surface, not be silently absorbed — an internal retry that quietly
 * succeeds on the second attempt hides the same signal a model fallback
 * would, just one layer down. One attempt, visible outcome.
 *
 * Moved verbatim from `feature/poc-implementation`'s `src/resolver/jev-client.ts`,
 * minus `resolveModelVersion` — that read a `ConnectionStatus`'s settings,
 * a concept this milestone drops (ADR 0009: "the runtime credential store...
 * dropped from core. `apiKey: string`"). `createDino`'s model config already
 * carries a pinned `model` string directly.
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
