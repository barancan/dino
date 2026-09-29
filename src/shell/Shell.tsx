"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AttentionItem } from "@/contracts/pack";
import type { ComponentId, SurfacePatch, SurfaceState } from "@/contracts/surface";
import type { InputEvent, IntentFailure, Mode, ResolveOutcome } from "@/contracts/intent";
import type { RenderContext } from "@/contracts/component";
import { catalog } from "@/ui";
import { createHistory, commit, type SurfaceHistory } from "@/surface";
import { createCatalogValidator, type ComposeFrame } from "@/composer";
import { dispatchManipulation } from "./manipulate";
import { createFreezeQueue, reportInteraction as freezeReport, submitExternalBatch } from "./interactionFreeze";
import type { FreezeQueue } from "./interactionFreeze";
import { attentionSyncPatches } from "./liveSync";
import { gate, type Gate } from "./confidenceGate";
import { SurfaceRenderer } from "./SurfaceRenderer";
import { AttentionActionRow } from "./AttentionActionRow";
import { DegradedState } from "./DegradedState";
import { readNdjson } from "./ndjson";

const validator = createCatalogValidator(catalog);
const ATTENTION_POLL_MS = 20_000;
const RECENT_INTENTS_MAX = 3;

interface TranscriptTurn {
  id: string;
  label: string;
  at: string;
  outcome: "resolving" | "composing" | Gate | { kind: "route_failure"; reason: string; detail: string };
}

export function Shell({ initialState, initialAttentionItems }: { initialState: SurfaceState; initialAttentionItems: AttentionItem[] }) {
  const [history, setHistory] = useState<SurfaceHistory>(() => createHistory(initialState));
  const freezeRef = useRef<FreezeQueue>(createFreezeQueue());
  const attentionRef = useRef<AttentionItem[]>(initialAttentionItems);
  const recentModesRef = useRef<Mode[]>([]);
  const [transcript, setTranscript] = useState<TranscriptTurn[]>([]);
  const [offered, setOffered] = useState<{ label: string; patches: SurfacePatch[] } | null>(null);
  const [utterance, setUtterance] = useState("");

  const applyNow = useCallback((patches: readonly SurfacePatch[]) => {
    setHistory((h) => {
      const result = commit(h, patches, validator);
      // A rejected batch (unknown id, schema-invalid props) never reaches
      // the renderer — commit() returns the ORIGINAL history unchanged. This
      // is the surface engine's own atomicity guarantee (src/surface/README.md)
      // showing up at the shell boundary: a bad turn simply doesn't happen.
      return result.ok ? result.history : h;
    });
  }, []);

  const drainOrQueue = useCallback(
    (patches: readonly SurfacePatch[]) => {
      const { applyNow: shouldApply, queue } = submitExternalBatch(freezeRef.current, patches);
      freezeRef.current = queue;
      if (shouldApply) applyNow(patches);
    },
    [applyNow],
  );

  const reportInteraction = useCallback(
    (state: Parameters<RenderContext["reportInteraction"]>[0]) => {
      const { queue, drained } = freezeReport(freezeRef.current, state);
      freezeRef.current = queue;
      // "must then apply in order" — drained batches apply sequentially,
      // never merged or reordered (Agent G's interaction-freeze test suite).
      for (const batch of drained) applyNow(batch);
    },
    [applyNow],
  );

  const runCompose = useCallback(
    async (intent: ResolveOutcome, label: string, turnId: string) => {
      if ("failed" in intent) return; // resolveIntent already reported the failure
      const g = gate(intent);
      if (g.kind !== "result") return;

      if (g.result.primary === "text") {
        // Rung one: no canvas change. See Docs/composer-shell.md, "What I
        // could not do" — a dedicated prose-answer path is out of scope for
        // this composer (its contract only emits patches/synthesis_needed).
        setTranscript((t) => t.map((turn) => (turn.id === turnId ? { ...turn, outcome: g } : turn)));
        return;
      }

      setTranscript((t) => t.map((turn) => (turn.id === turnId ? { ...turn, outcome: "composing" } : turn)));
      try {
        const response = await fetch("/api/compose", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ intent, state: history.state }),
        });
        let finalPatches: SurfacePatch[] | null = null;
        for await (const frame of readNdjson<ComposeFrame>(response)) {
          if (!frame.ok) {
            setTranscript((t) => t.map((turn) => (turn.id === turnId ? { ...turn, outcome: { kind: "route_failure", reason: frame.reason, detail: frame.detail } } : turn)));
            return;
          }
          if (frame.outcome.kind === "patches" && frame.final) {
            finalPatches = frame.outcome.patches;
          }
        }
        if (!finalPatches) return;

        if (g.result.primary === "take") {
          drainOrQueue(finalPatches);
          setTranscript((t) => t.map((turn) => (turn.id === turnId ? { ...turn, outcome: g } : turn)));
        } else {
          // "medium → offer it, do not impose" — held for an explicit Apply.
          setOffered({ label, patches: finalPatches });
          setTranscript((t) => t.map((turn) => (turn.id === turnId ? { ...turn, outcome: g } : turn)));
        }
      } catch (err) {
        setTranscript((t) =>
          t.map((turn) =>
            turn.id === turnId ? { ...turn, outcome: { kind: "route_failure", reason: "network", detail: err instanceof Error ? err.message : String(err) } } : turn,
          ),
        );
      }
    },
    [drainOrQueue, history.state],
  );

  const resolve = useCallback(
    async (event: InputEvent, label: string) => {
      const turnId = crypto.randomUUID();
      setTranscript((t) => [...t, { id: turnId, label, at: event.at, outcome: "resolving" as const }].slice(-20));
      try {
        const response = await fetch("/api/resolve", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ event, state: history.state, recentIntents: recentModesRef.current }),
        });
        const outcome = (await response.json()) as ResolveOutcome;
        if (!("failed" in outcome)) {
          recentModesRef.current = [...recentModesRef.current, outcome.mode.choice].slice(-RECENT_INTENTS_MAX);
        }
        const g = gate(outcome);
        setTranscript((t) => t.map((turn) => (turn.id === turnId ? { ...turn, outcome: g } : turn)));
        await runCompose(outcome, label, turnId);
      } catch (err) {
        const failure: IntentFailure = { failed: true, reason: "network", latencyMs: 0, detail: err instanceof Error ? err.message : String(err) };
        setTranscript((t) => t.map((turn) => (turn.id === turnId ? { ...turn, outcome: { kind: "failure", failure } } : turn)));
      }
    },
    [history.state, runCompose],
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
          void resolve(result.event, result.event.kind === "manipulation" ? (result.event.description ?? `${action} on ${componentId}`) : action);
        } else {
          // eslint-disable-next-line no-console
          console.warn(`dino shell: no ManipulationSpec for action "${action}" on component "${componentId}"`);
        }
      },
    }),
    [applyNow, history.state, resolve],
  );

  // ADR 0006 liveness: poll the deterministic attention core, diff, and
  // submit through interaction freeze exactly like a manipulation's patches
  // are NOT — external changes ALWAYS go through the freeze queue.
  useEffect(() => {
    const interval = setInterval(() => {
      void (async () => {
        try {
          const response = await fetch("/api/packs/linear/attention");
          if (!response.ok) return;
          const body = (await response.json()) as { items: AttentionItem[] };
          const patches = attentionSyncPatches(attentionRef.current, body.items, new Date());
          attentionRef.current = body.items;
          if (patches.length > 0) drainOrQueue(patches);
        } catch {
          // A poll failing degrades to "stale until the next tick", not a
          // visible error — this mirrors the pack's own adapter contract
          // (a transient poll failure is not the same class of failure as
          // an unconfigured connection, which the cold start itself
          // already surfaced).
        }
      })();
    }, ATTENTION_POLL_MS);
    return () => clearInterval(interval);
  }, [drainOrQueue]);

  const submitUtterance = useCallback(() => {
    const text = utterance.trim();
    if (!text) return;
    setUtterance("");
    void resolve({ kind: "utterance", text, at: new Date().toISOString() }, text);
  }, [resolve, utterance]);

  return (
    <div className="flex min-h-screen flex-col gap-8 bg-background px-6 py-8 lg:flex-row lg:gap-10 lg:px-10">
      <main className="flex-1 lg:max-w-[68ch]">
        <SurfaceRenderer state={history.state} catalog={catalog} makeContext={makeContext} />
        <div className="mt-6">
          <AttentionActionRow items={attentionRef.current} />
        </div>
      </main>

      <aside className="flex w-full flex-col gap-4 rounded-card border border-border bg-rail-surface p-4 text-rail-ink lg:w-96 lg:shrink-0" aria-label="Transcript">
        <div className="flex flex-col gap-3 overflow-y-auto">
          {transcript.length === 0 && <p className="text-sm text-content-tertiary">Ask a question, or click anything on the left.</p>}
          {transcript.map((turn) => (
            <div key={turn.id} className="flex flex-col gap-1 border-b border-border-subtle pb-3 last:border-none">
              <p className="text-sm font-medium">{turn.label}</p>
              <TurnOutcome outcome={turn.outcome} />
            </div>
          ))}
        </div>

        {offered && (
          <div className="flex flex-col gap-2 rounded-card border border-content-primary p-3 text-sm">
            <p className="font-medium">A view is ready: {offered.label}</p>
            <div className="flex gap-2">
              <button
                type="button"
                className="dino-press rounded-pill bg-content-primary px-3 py-1.5 text-xs font-medium text-background"
                onClick={() => {
                  drainOrQueue(offered.patches);
                  setOffered(null);
                }}
              >
                Apply
              </button>
              <button type="button" className="rounded-pill border border-border px-3 py-1.5 text-xs font-medium" onClick={() => setOffered(null)}>
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Always reachable, one keystroke — the escape hatch on every screen. */}
        <form
          className="mt-auto flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submitUtterance();
          }}
        >
          <label htmlFor="dino-utterance" className="sr-only">
            Ask dino
          </label>
          <input
            id="dino-utterance"
            value={utterance}
            onChange={(e) => setUtterance(e.target.value)}
            placeholder="Ask, or describe a change…"
            className="w-full rounded-pill border border-border bg-background px-3 py-2 text-sm text-content-primary"
          />
          <button type="submit" className="dino-press rounded-pill bg-content-primary px-4 py-2 text-sm font-medium text-background">
            Send
          </button>
        </form>
      </aside>
    </div>
  );
}

function TurnOutcome({ outcome }: { outcome: TranscriptTurn["outcome"] }) {
  if (outcome === "resolving") return <p className="text-xs text-content-tertiary">Thinking…</p>;
  if (outcome === "composing") return <p className="text-xs text-content-tertiary">Composing…</p>;
  if ("kind" in outcome && outcome.kind === "failure") return <DegradedState failure={outcome.failure} />;
  if ("kind" in outcome && outcome.kind === "route_failure") {
    return (
      <p className="text-xs text-viz-status-critical">
        {outcome.reason === "not_configured" ? "No composer provider is configured yet." : `Composer error: ${outcome.detail}`}
      </p>
    );
  }
  if ("kind" in outcome && outcome.kind === "result") {
    const { primary, runnerUp } = outcome.result;
    return (
      <div className="flex flex-col gap-0.5">
        <p className="text-xs text-content-tertiary">
          {primary === "take" && "Applied to the canvas."}
          {primary === "offer" && "Offered above — not applied automatically."}
          {primary === "text" && "Handled without changing the canvas."}
        </p>
        {runnerUp && <p className="text-xs text-content-tertiary">Might also have meant: {runnerUp.mode.toLowerCase()}</p>}
      </div>
    );
  }
  return null;
}
