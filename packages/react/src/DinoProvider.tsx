"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import {
  commit,
  createCatalogValidator,
  createFreezeQueue,
  createHistory,
  dispatchManipulation,
  isIntentFailure,
  reportInteraction as reportInteractionPure,
  submitExternalBatch,
  type ActionProposal,
  type ComponentId,
  type InputEvent,
  type Layout,
  type ProseBlock,
  type RenderContext,
  type ResolveOutcome,
  type SurfaceHistory,
  type SurfacePatch,
  type SurfaceState,
  type TurnFailureReason,
} from "@dino/core";
import type { DinoClient } from "./client";
import type { ReactCatalog } from "./catalog";

/**
 * The runtime loop, moved from `feature/poc-implementation`'s
 * `src/shell/Shell.tsx:60-213` — zero markup here (`DinoComposer` supplies
 * the default input/rail/degraded-state UI; `DinoSurface` supplies the
 * renderer). `DinoProvider` owns exactly what the shell owned: the patch
 * history, the interaction-freeze queue, the manipulation dispatcher, and
 * the transcript — now driven by ONE `client.turn()` NDJSON stream instead
 * of two separate `/api/resolve` + `/api/compose` fetches.
 *
 * M2 ADDITIONS: `layout` (declared regions — needed for the engine's
 * `validateSlot`, same as `catalog` feeds `validateProps`); handling for
 * the `"prose"` frame (rendered in the transcript, canvas untouched) and
 * the `"offer"` frame (rendered with apply/dismiss — `applyOffer` routes
 * through the SAME `drainOrQueue` path as any other patch batch, so the
 * interaction-freeze queue is never bypassed by an accepted offer); and
 * `useDinoIntent()` (left out of M1's scope — the data it needs,
 * `ResolveOutcome<I>` per turn, already existed via the `"resolve"` frame,
 * it just wasn't retained on `TranscriptTurn` until now).
 *
 * M3 ADDITIONS: a `proposals` map (every `ActionProposal` seen this
 * session, keyed by id — kept current across approve/reject so a rendered
 * `ProposalCard`/chip always reflects the latest status); `approve`/
 * `reject`, which call `client.approve`/`client.reject` (the HTTP half of
 * `dino.proposals.approve`/`reject`) and, on a successful approve, push
 * `result.patches` through the SAME `drainOrQueue` path as any other patch
 * batch — the freeze queue is never bypassed by an approved action
 * (`Docs/06-runtime-design.md`, "The tools inversion"). Handling for the
 * `"proposal"` frame (a standalone `ActionTool` `tool_use`, rendered as a
 * `ProposalCard`) and the `"prose"` frame's new `proposals` field (rendered
 * as chips under the sentence).
 */
export interface TranscriptTurn<I extends string> {
  id: string;
  label: string;
  status: "resolving" | "composing" | "done" | "failed" | "offered" | "dismissed";
  outcome?: ResolveOutcome<I>;
  failure?: { reason: TurnFailureReason; detail: string };
  /** `proposalIds` are looked up live against `DinoContextValue.proposals`
   *  at render time, so a chip always shows the CURRENT status, not a
   *  snapshot from the moment the turn finished. */
  prose?: { blocks: ProseBlock[]; proposalIds: string[] };
  offer?: { patches: SurfacePatch<I>[] };
  /** Standalone `"proposal"` frames seen during this turn — rendered as
   *  `ProposalCard`s, independent of rung (a `card`/`takeover` turn can
   *  propose an action too). Same live-lookup convention as `prose`. */
  proposalIds?: string[];
}

export interface DinoContextValue<I extends string> {
  state: SurfaceState<I>;
  catalog: ReactCatalog<I>;
  layout: Layout;
  transcript: TranscriptTurn<I>[];
  /** Enters an utterance as this turn's `InputEvent`. */
  submitUtterance: (text: string) => void;
  /** One `RenderContext` per rendered node — `DinoSurface` calls this once
   *  per component id it walks. */
  makeContext: (componentId: ComponentId) => RenderContext;
  /** What a host wires `ExternalChange.patches` to — the SAME primitive as
   *  a user manipulation, routed through the same interaction-freeze queue. */
  pushExternal: (patches: SurfacePatch<I>[]) => void;
  /** Accepts an offered view (a turn with `status === "offered"`) — applies
   *  its patches through the SAME freeze-queue path as any other batch,
   *  never a shortcut. A no-op if the turn isn't currently offered. */
  applyOffer: (turnId: string) => void;
  /** Declines an offered view — the canvas stays exactly as it was; the
   *  patches are discarded, never applied. */
  dismissOffer: (turnId: string) => void;
  /** Every `ActionProposal` seen this session, keyed by id — the single
   *  source of truth `ProposalCard`/chip rendering reads, kept current by
   *  `approve`/`reject`. */
  proposals: Record<string, ActionProposal>;
  /** Calls `client.approve(id)` — the HTTP half of
   *  `dino.proposals.approve(id)`, the only caller of `ActionTool.run`. On
   *  success, any `result.patches` are pushed through the SAME freeze-queue
   *  path as any other batch (`pushExternal`'s own primitive) — never a
   *  bypass. A no-op (besides recording the failure) if the proposal is
   *  unknown or already decided. */
  approve: (id: string) => void;
  /** Calls `client.reject(id)` — runs nothing; the rejected proposal stays
   *  visible with `status: "rejected"`, recorded as signal. */
  reject: (id: string) => void;
}

const DinoContext = createContext<DinoContextValue<never> | null>(null);

export interface DinoProviderProps<I extends string> {
  client: DinoClient<I>;
  initialState: SurfaceState<I>;
  catalog: ReactCatalog<I>;
  /** Declared regions — required, same as `catalog`: the engine's
   *  `validateSlot` (wired below) and `DinoSurface`'s default renderer both
   *  need it. Pass the SAME `Layout` object `principles.layout` uses on the
   *  server (plain shared data, e.g. a `dino.layout.ts` both configs
   *  import — no secret in it). */
  layout: Layout;
  children: ReactNode;
}

const RECENT_INTENTS_MAX = 3;

export function DinoProvider<I extends string>({ client, initialState, catalog, layout, children }: DinoProviderProps<I>) {
  const validator = useMemo(() => createCatalogValidator(catalog, layout), [catalog, layout]);
  // The engine (packages/core/src/surface) is generic over `I` end to end, so
  // history.state is SurfaceState<I> with no narrowing needed anywhere below.
  const [history, setHistory] = useState<SurfaceHistory<I>>(() => createHistory<I>(initialState));
  const freezeRef = useRef(createFreezeQueue<I>());
  const recentRef = useRef<I[]>([]);
  const [transcript, setTranscript] = useState<TranscriptTurn<I>[]>([]);
  const [proposals, setProposals] = useState<Record<string, ActionProposal>>({});

  const applyNow = useCallback(
    (patches: readonly SurfacePatch<I>[]) => {
      setHistory((h) => {
        // A rejected batch (unknown id, schema-invalid props, a `slot`
        // outside a declared region) never reaches the renderer — `commit`
        // returns the ORIGINAL history unchanged, the surface engine's own
        // atomicity guarantee.
        const result = commit(h, patches, validator);
        return result.ok ? result.history : h;
      });
    },
    [validator],
  );

  const drainOrQueue = useCallback(
    (patches: readonly SurfacePatch<I>[]) => {
      const { applyNow: shouldApply, queue } = submitExternalBatch(freezeRef.current, patches);
      freezeRef.current = queue;
      if (shouldApply) applyNow(patches);
    },
    [applyNow],
  );

  const reportInteraction = useCallback(
    (state: Parameters<RenderContext["reportInteraction"]>[0]) => {
      const { queue, drained } = reportInteractionPure(freezeRef.current, state);
      freezeRef.current = queue;
      // "must then apply in order" — drained batches apply sequentially,
      // never merged or reordered.
      for (const batch of drained) applyNow(batch);
    },
    [applyNow],
  );

  const runTurn = useCallback(
    async (event: InputEvent, label: string) => {
      const turnId = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
      setTranscript((t) => [...t, { id: turnId, label, status: "resolving" as const }].slice(-20));
      try {
        for await (const frame of client.turn(event, history.state, recentRef.current)) {
          switch (frame.kind) {
            case "resolve": {
              if (!isIntentFailure(frame.outcome)) {
                recentRef.current = [...recentRef.current, frame.outcome.mode.choice].slice(-RECENT_INTENTS_MAX);
              }
              setTranscript((t) => t.map((turn) => (turn.id === turnId ? { ...turn, status: "composing" as const, outcome: frame.outcome } : turn)));
              break;
            }
            case "patches": {
              drainOrQueue(frame.patches);
              setTranscript((t) => t.map((turn) => (turn.id === turnId ? { ...turn, status: "done" as const } : turn)));
              break;
            }
            case "prose": {
              // Rung "text" — the canvas is NOT touched; the answer lives
              // only in the transcript. `frame.proposals` (M3) is every
              // ActionProposal created during THIS turn — recorded into the
              // live `proposals` map, referenced from the turn by id so a
              // rendered chip always reflects the CURRENT status.
              const ids = frame.proposals.map((p) => p.id);
              if (frame.proposals.length > 0) {
                setProposals((prev) => {
                  const next = { ...prev };
                  for (const p of frame.proposals) next[p.id] = p;
                  return next;
                });
              }
              setTranscript((t) =>
                t.map((turn) => (turn.id === turnId ? { ...turn, status: "done" as const, prose: { blocks: frame.blocks, proposalIds: ids } } : turn)),
              );
              break;
            }
            case "proposal": {
              // Streamed independent of rung — `DinoComposer` renders this
              // as a standalone `ProposalCard`.
              setProposals((prev) => ({ ...prev, [frame.proposal.id]: frame.proposal }));
              setTranscript((t) =>
                t.map((turn) => (turn.id === turnId ? { ...turn, proposalIds: [...(turn.proposalIds ?? []), frame.proposal.id] } : turn)),
              );
              break;
            }
            case "offer": {
              // Confidence in the offer band: render, don't apply.
              setTranscript((t) => t.map((turn) => (turn.id === turnId ? { ...turn, status: "offered" as const, offer: { patches: frame.patches } } : turn)));
              break;
            }
            case "failure": {
              setTranscript((t) =>
                t.map((turn) =>
                  turn.id === turnId ? { ...turn, status: "failed" as const, failure: { reason: frame.reason, detail: frame.detail } } : turn,
                ),
              );
              break;
            }
            // tool_call/tool_result/tool_error/skeleton: progress frames
            // `DinoComposer`'s minimal UI doesn't surface individually —
            // the seam (this switch already exhausts `TurnFrame["kind"]`)
            // is here for a richer composer to hook into later.
            default:
              break;
          }
        }
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        setTranscript((t) =>
          t.map((turn) => (turn.id === turnId ? { ...turn, status: "failed" as const, failure: { reason: "provider_unreachable", detail } } : turn)),
        );
      }
    },
    [client, history.state, drainOrQueue],
  );

  const submitUtterance = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      void runTurn({ kind: "utterance", text: trimmed, at: new Date().toISOString() }, trimmed);
    },
    [runTurn],
  );

  const makeContext = useCallback(
    (componentId: ComponentId): RenderContext => ({
      reportInteraction,
      emit: (action, payload) => {
        const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
        const result = dispatchManipulation(componentId, action, record, history.state, catalog, () => new Date().toISOString());
        if (result.kind === "fastPath") {
          applyNow(result.patches); // the user's own action — never queued, never routed through freeze.
        } else if (result.kind === "resolve") {
          void runTurn(result.event, result.event.kind === "manipulation" ? (result.event.description ?? `${action} on ${componentId}`) : action);
        } else if (typeof console !== "undefined") {
          console.warn(`dino: no ManipulationSpec for action "${action}" on component "${componentId}"`);
        }
      },
    }),
    [reportInteraction, history.state, catalog, applyNow, runTurn],
  );

  const pushExternal = useCallback((patches: SurfacePatch<I>[]) => drainOrQueue(patches), [drainOrQueue]);

  const applyOffer = useCallback(
    (turnId: string) => {
      setTranscript((t) => {
        const turn = t.find((x) => x.id === turnId);
        if (!turn || turn.status !== "offered" || !turn.offer) return t;
        // Same queue as any other patch batch — an accepted offer is never
        // a shortcut around the interaction freeze.
        drainOrQueue(turn.offer.patches);
        return t.map((x) => (x.id === turnId ? { ...x, status: "done" as const } : x));
      });
    },
    [drainOrQueue],
  );

  const dismissOffer = useCallback((turnId: string) => {
    setTranscript((t) => t.map((x) => (x.id === turnId && x.status === "offered" ? { ...x, status: "dismissed" as const } : x)));
  }, []);

  const approve = useCallback(
    (id: string) => {
      void (async () => {
        try {
          const outcome = await client.approve(id);
          if (outcome.ok) {
            setProposals((p) => ({ ...p, [outcome.proposal.id]: outcome.proposal }));
            // Same freeze queue as every other patch batch — approving a
            // proposal is never a bypass (Docs/06-runtime-design.md, "The
            // tools inversion").
            if (outcome.result.patches && outcome.result.patches.length > 0) {
              drainOrQueue(outcome.result.patches as SurfacePatch<I>[]); // ActionResult.patches is I=string; widening in is sound (I extends string), same discipline as Docs/07-m1-boundary.md's freeze-queue casts.
            }
          } else if (outcome.proposal) {
            setProposals((p) => ({ ...p, [outcome.proposal!.id]: outcome.proposal! }));
          }
        } catch (err) {
          if (typeof console !== "undefined") console.warn(`dino: approve("${id}") failed`, err);
        }
      })();
    },
    [client, drainOrQueue],
  );

  const reject = useCallback(
    (id: string) => {
      void (async () => {
        try {
          const outcome = await client.reject(id);
          if (outcome.ok) setProposals((p) => ({ ...p, [outcome.proposal.id]: outcome.proposal }));
        } catch (err) {
          if (typeof console !== "undefined") console.warn(`dino: reject("${id}") failed`, err);
        }
      })();
    },
    [client],
  );

  const value = useMemo<DinoContextValue<I>>(
    () => ({
      state: history.state,
      catalog,
      layout,
      transcript,
      submitUtterance,
      makeContext,
      pushExternal,
      applyOffer,
      dismissOffer,
      proposals,
      approve,
      reject,
    }),
    [history.state, catalog, layout, transcript, submitUtterance, makeContext, pushExternal, applyOffer, dismissOffer, proposals, approve, reject],
  );

  return <DinoContext.Provider value={value as unknown as DinoContextValue<never>}>{children}</DinoContext.Provider>;
}

/** Reads the current dino runtime state — surface, transcript, and the
 *  submit/emit/pushExternal entry points. Must be called under
 *  `<DinoProvider>`. */
export function useDino<I extends string = string>(): DinoContextValue<I> {
  const value = useContext(DinoContext);
  if (!value) throw new Error("useDino() must be called within a <DinoProvider>");
  return value as unknown as DinoContextValue<I>;
}

/** The most recent turn's classification — `null` before any turn has
 *  resolved. Left out of M1's scope (`Docs/07-m1-boundary.md`); the data
 *  was always reachable via `useDino().transcript`'s `"resolve"` frame, this
 *  just names the common case directly instead of every consumer re-deriving
 *  "the last turn with an outcome" by hand. */
export function useDinoIntent<I extends string = string>(): ResolveOutcome<I> | null {
  const { transcript } = useDino<I>();
  for (let i = transcript.length - 1; i >= 0; i--) {
    const outcome = transcript[i]?.outcome;
    if (outcome) return outcome;
  }
  return null;
}
