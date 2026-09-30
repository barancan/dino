import { readNdjson, type InputEvent, type IntentSet, type SurfaceState, type TurnFrame } from "@dino/core";
import type { ReactCatalog } from "./catalog";

/**
 * The developer's client config has NO field a key could go in
 * (`Docs/06-runtime-design.md`, "The `ConnectionId` split") — `endpoint`,
 * `intents`, `catalog`, an optional `fetch` override for tests/interception.
 * `@dino/core/server` is never imported from this file or anything it
 * imports; the package's `"browser": null` export condition also makes
 * that fail at bundle time if it ever happened by accident.
 */
export interface DinoClientConfig<I extends string> {
  /** Base path `dino.handlers.next()` is mounted at, e.g. `/api/dino`. */
  endpoint: string;
  intents: IntentSet<I>;
  catalog: ReactCatalog<I>;
  fetch?: typeof fetch;
}

export interface DinoClient<I extends string> {
  intents: IntentSet<I>;
  catalog: ReactCatalog<I>;
  /** Drives one turn over the server's NDJSON stream. */
  turn(event: InputEvent, state: SurfaceState<I> | null, recentIntents: readonly I[]): AsyncGenerator<TurnFrame<I>>;
  /** GET .../cold-start — deterministic, no model, no classifier call on
   *  the server side of this (`server/dino.ts`'s `coldStart()`). A Next.js
   *  host typically calls `dino.coldStart()` directly in a server component
   *  instead (one fewer network hop for the very first paint); this exists
   *  for a client-only host, or any host that isn't already running on the
   *  same process as `@dino/core/server`. */
  coldStart(): Promise<SurfaceState<I> | null>;
}

export function createDinoClient<I extends string>(config: DinoClientConfig<I>): DinoClient<I> {
  const fetchImpl = config.fetch ?? fetch;

  async function* turn(event: InputEvent, state: SurfaceState<I> | null, recentIntents: readonly I[]): AsyncGenerator<TurnFrame<I>> {
    const response = await fetchImpl(`${config.endpoint}/turn`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event, state, recentIntents }),
    });
    if (!response.ok) {
      yield {
        kind: "failure",
        reason: "provider_unreachable",
        detail: `dino turn endpoint returned ${response.status} ${response.statusText}`,
      };
      return;
    }
    yield* readNdjson<TurnFrame<I>>(response);
  }

  async function coldStart(): Promise<SurfaceState<I> | null> {
    const response = await fetchImpl(`${config.endpoint}/cold-start`, { method: "GET" });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    return (body ?? null) as SurfaceState<I> | null;
  }

  return { intents: config.intents, catalog: config.catalog, turn, coldStart };
}
