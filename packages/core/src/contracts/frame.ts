import type { IntentFailure, ResolveOutcome } from "./intent";
import type { SourceRef, SurfacePatch } from "./surface";
import type { ActionProposal } from "./tool";

/**
 * The canonical shape of a rung-`text` answer — carried on the `"prose"`
 * `TurnFrame`. Lives here (isomorphic root), not `@dino/react/primitives`'s
 * `ProseBlock`: the composer (`@dino/core/server`) produces it with no
 * React in its dependency graph, and the wire shape is data, not a secret,
 * same reasoning as `TurnFrame` itself (`Docs/07-m1-boundary.md`).
 * Structurally identical to the starter `Prose` primitive's own schema on
 * purpose, so `DinoComposer` can hand a `"prose"` frame's `blocks` straight
 * to `<Prose>` with no conversion.
 */
export interface ProseInlineSpan {
  text: string;
  strong?: boolean;
  /** A span grounded in a fetched record gets an inline citation. */
  source?: SourceRef;
}
export type ProseBlock =
  | { kind: "heading"; level: 1 | 2 | 3; text: string }
  | { kind: "paragraph"; inline: ProseInlineSpan[] }
  | { kind: "list"; ordered?: boolean; items: ProseInlineSpan[][] };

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
  | "invalid_response"
  /** M2: a card-rung turn emitted a patch outside its structural
   *  vocabulary (`removeComponent`/`moveComponent`/`setMode`), or a patch
   *  (of any rung) whose `slot` is not a declared region, or whose `type`
   *  is outside that region's `allow` list. A typed failure, never a
   *  throw — the canvas is left untouched (`Docs/06-runtime-design.md`,
   *  "The three-rung gate, wired"). */
  | "rung_restricted";

export type TurnFrame<I extends string = string> =
  | { kind: "resolve"; outcome: ResolveOutcome<I> }
  | { kind: "tool_call"; name: string; input: unknown }
  | { kind: "tool_result"; name: string; recordCount: number }
  | { kind: "tool_error"; name: string; error: string }
  /** A progressive, best-effort preview — NEVER committed to history; only
   *  the final `"patches"` frame is authoritative. */
  | { kind: "skeleton"; patches: SurfacePatch<I>[] }
  /** M3: one `ActionTool` `tool_use` became a proposal — streamed the
   *  moment it is created, independent of rung. `DinoComposer` renders
   *  each of these as a `ProposalCard`. Never a signal that anything was
   *  executed (`Docs/06-runtime-design.md`, "The tools inversion"). */
  | { kind: "proposal"; proposal: ActionProposal }
  /** Rung `text`: a prose answer in the transcript rail. The canvas is NOT
   *  touched — `DinoProvider` never applies these as surface patches.
   *  `proposals` (M3) is what the old `inline` rung was ever for — a small
   *  action offered from a sentence, rendered as approval chips under it. */
  | { kind: "prose"; blocks: ProseBlock[]; proposals: ActionProposal[] }
  /** Rung `card`/`takeover`, confidence >= `takeoverMinConfidence`: applied
   *  immediately, through the same interaction-freeze queue as any other
   *  patch batch. */
  | { kind: "patches"; patches: SurfacePatch<I>[] }
  /** Rung `card`/`takeover`, confidence in the offer band (between
   *  `offerMinConfidence` and `takeoverMinConfidence`): the SAME shape as
   *  `"patches"`, but `DinoProvider` does not auto-apply it — it renders as
   *  an offered view (apply/dismiss) until the user accepts it, at which
   *  point applying goes through the identical freeze-queue path
   *  (`Docs/06-runtime-design.md`, "The three-rung gate, wired"). */
  | { kind: "offer"; patches: SurfacePatch<I>[] }
  | { kind: "failure"; reason: TurnFailureReason; detail: string };
