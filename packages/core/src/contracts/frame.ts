import type { IntentFailure, ResolveOutcome } from "./intent";
import type { SurfacePatch } from "./surface";

/**
 * `dino.turn()`'s stream unit — one `Dino<I>.turn()` call is
 * `AsyncGenerator<TurnFrame<I>>`, and this is what `DinoProvider`
 * (`@dino/react`) consumes over NDJSON.
 *
 * Lives at the isomorphic root, not under `./server`, even though every
 * `TurnFrame` is produced server-side: `DinoClient.turn()` (client code)
 * needs this SHAPE to parse the stream, and that is data, not logic or a
 * secret — the same reasoning `SurfaceState`/`SurfacePatch` already live at
 * the root. Nothing here can leak a key; a `TurnFrame` carries patches,
 * tool names, and typed failure reasons, never a `ModelConfig`.
 *
 * Resolver-stage failures (`IntentFailure["reason"]`) and composer-stage
 * failures collapse into ONE reason enum so `DinoProvider`/`DegradedState`
 * write a single switch, not two.
 */
export type TurnFailureReason =
  | IntentFailure["reason"]
  | "provider_unreachable"
  | "refused"
  | "truncated"
  | "no_tool_call"
  | "tool_budget_exhausted"
  | "invalid_response";

export type TurnFrame<I extends string = string> =
  | { kind: "resolve"; outcome: ResolveOutcome<I> }
  | { kind: "tool_call"; name: string; input: unknown }
  | { kind: "tool_result"; name: string; recordCount: number }
  | { kind: "tool_error"; name: string; error: string }
  /** A progressive, best-effort preview — NEVER committed to history; only
   *  the final `"patches"` frame is authoritative. */
  | { kind: "skeleton"; patches: SurfacePatch<I>[] }
  | { kind: "patches"; patches: SurfacePatch<I>[] }
  | { kind: "failure"; reason: TurnFailureReason; detail: string };
