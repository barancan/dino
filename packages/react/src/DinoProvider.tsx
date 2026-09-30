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
  type ComponentId,
  type InputEvent,
  type RenderContext,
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
 */
export interface TranscriptTurn<I extends string> {
  id: string;
  label: string;
  status: "resolving" | "composing" | "done" | "failed";
  failure?: { reason: TurnFailureReason; detail: string };
}

export interface DinoContextValue<I extends string> {
  state: SurfaceState<I>;
  catalog: ReactCatalog<I>;
  transcript: TranscriptTurn<I>[];
  /** Enters an utterance as this turn's `InputEvent`. */
  submitUtterance: (text: string) => void;
  /** One `RenderContext` per rendered node — `DinoSurface` calls this once
   *  per component id it walks. */
  makeContext: (componentId: ComponentId) => RenderContext;
  /** What a host wires `ExternalChange.patches` to — the SAME primitive as
   *  a user manipulation, routed through the same interaction-freeze queue. */
  pushExternal: (patches: SurfacePatch<I>[]) => void;
}

const DinoContext = createContext<DinoContextValue<never> | null>(null);

export interface DinoProviderProps<I extends string> {
  client: DinoClient<I>;
  initialState: SurfaceState<I>;
  catalog: ReactCatalog<I>;
  children: ReactNode;
}

const RECENT_INTENTS_MAX = 3;

export function DinoProvider<I extends string>({ client, initialState, catalog, children }: DinoProviderProps<I>) {
  const validator = useMemo(() => createCatalogValidator(catalog), [catalog]);
  // `SurfaceHistory`/`createHistory`/`commit` (packages/core/src/surface, M0,
  // moved verbatim) are NOT generic over `I` — by design, per
  // `Docs/06-runtime-design.md`'s generics section: `I` threads through
  // `SurfaceState`/`SurfacePatch` themselves, not through the engine that
  // moves them. `SurfaceState<I>` -> `SurfaceState` is a safe widen going
  // in; the casts below narrow back to `SurfaceState<I>` at the boundary
  // where dino's OWN generic contracts (`dispatchManipulation`,
  // `client.turn`) need it. See `Docs/07-m1-boundary.md`.
  const [history, setHistory] = useState<SurfaceHistory>(() => createHistory(initialState));
  const freezeRef = useRef(createFreezeQueue<I>());
  const recentRef = useRef<I[]>([]);
  const [transcript, setTranscript] = useState<TranscriptTurn<I>[]>([]);

  const applyNow = useCallback(
    (patches: readonly SurfacePatch<I>[]) => {
      setHistory((h) => {
        // A rejected batch (unknown id, schema-invalid props) never reaches
        // the renderer — `commit` returns the ORIGINAL history unchanged,
        // the surface engine's own atomicity guarantee.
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
        for await (const frame of client.turn(event, history.state as SurfaceState<I>, recentRef.current)) {
          switch (frame.kind) {
            case "resolve": {
              if (!isIntentFailure(frame.outcome)) {
                recentRef.current = [...recentRef.current, frame.outcome.mode.choice].slice(-RECENT_INTENTS_MAX);
              }
              setTranscript((t) => t.map((turn) => (turn.id === turnId ? { ...turn, status: "composing" as const } : turn)));
              break;
            }
            case "patches": {
              drainOrQueue(frame.patches);
              setTranscript((t) => t.map((turn) => (turn.id === turnId ? { ...turn, status: "done" as const } : turn)));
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
            // `DinoComposer`'s minimal M1 UI doesn't surface individually —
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
        const result = dispatchManipulation(componentId, action, record, history.state as SurfaceState<I>, catalog, () => new Date().toISOString());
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

  const value = useMemo<DinoContextValue<I>>(
    () => ({ state: history.state as SurfaceState<I>, catalog, transcript, submitUtterance, makeContext, pushExternal }),
    [history.state, catalog, transcript, submitUtterance, makeContext, pushExternal],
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
