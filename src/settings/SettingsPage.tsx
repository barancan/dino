"use client";

import { useCallback, useEffect, useState } from "react";
import type { ConnectionId, ConnectionStatus } from "@/contracts";
import { ANTHROPIC_MODELS, JEV_DEFAULT_MODEL, OPENAI_MODELS } from "@/contracts";
import { CONNECTIONS_ORDER } from "./connectionMeta";
import { ANTHROPIC_MODEL_OPTIONS, OPENAI_MODEL_OPTIONS, notesFor } from "./modelOptions";
import { ConnectionSection } from "./ConnectionSection";
import { DocsConnectionSection } from "./DocsConnectionSection";
import { ThresholdControls } from "./ThresholdControls";
import { fetchAllStatuses, putSecret, putSettings, testConnection, type TestResult } from "./api";

type StatusMap = Partial<Record<ConnectionId, ConnectionStatus>>;
type BoolMap = Partial<Record<ConnectionId, boolean>>;
type StringMap = Partial<Record<ConnectionId, string>>;
type TestResultMap = Partial<Record<ConnectionId, TestResult>>;

/**
 * The settings page proper. Composes C's primitives over E's `/api/
 * connections` routes — no credential handling of its own. Every secret
 * value that ever exists here lives only inside `handleReplaceSecret`'s own
 * call stack, for the duration of one `await`, and is never assigned to
 * component state.
 */
export function SettingsPage() {
  const [statuses, setStatuses] = useState<StatusMap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [checking, setChecking] = useState<BoolMap>({});
  const [errorExpanded, setErrorExpanded] = useState<BoolMap>({});
  const [replacing, setReplacing] = useState<BoolMap>({});
  const [secretErrors, setSecretErrors] = useState<StringMap>({});
  const [modelErrors, setModelErrors] = useState<StringMap>({});
  const [testResults, setTestResults] = useState<TestResultMap>({});

  const loadAll = useCallback(async () => {
    setLoadError(null);
    try {
      const list = await fetchAllStatuses();
      const next: StatusMap = {};
      for (const status of list) next[status.id] = status;
      setStatuses(next);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const updateStatus = (next: ConnectionStatus) => {
    setStatuses((prev) => ({ ...prev, [next.id]: next }));
  };

  const handleTest = useCallback(async (id: ConnectionId) => {
    setChecking((prev) => ({ ...prev, [id]: true }));
    try {
      const result = await testConnection(id);
      setTestResults((prev) => ({ ...prev, [id]: result }));
    } catch (err) {
      setTestResults((prev) => ({ ...prev, [id]: { ok: false, detail: err instanceof Error ? err.message : String(err) } }));
    } finally {
      try {
        const fresh = await fetchAllStatuses();
        const match = fresh.find((s) => s.id === id);
        if (match) updateStatus(match);
      } catch {
        // Status refresh failing after a test doesn't need its own banner —
        // the test result above is already visible, and the next full load
        // (or another action against this row) will retry the fetch.
      }
      setChecking((prev) => ({ ...prev, [id]: false }));
    }
  }, []);

  const handleToggleError = useCallback((id: ConnectionId, expanded: boolean) => {
    setErrorExpanded((prev) => ({ ...prev, [id]: expanded }));
  }, []);

  const handleToggleReplace = useCallback((id: ConnectionId, next: boolean) => {
    setReplacing((prev) => ({ ...prev, [id]: next }));
    setSecretErrors((prev) => ({ ...prev, [id]: undefined }));
  }, []);

  // `value` is a real secret. It lives in this function's stack only, for
  // the span of this one `await putSecret(...)`, and is never stored in
  // React state — not even transiently in a "pending save" field.
  const handleReplaceSecret = useCallback(async (id: ConnectionId, value: string) => {
    try {
      const next = await putSecret(id, value);
      updateStatus(next);
      setReplacing((prev) => ({ ...prev, [id]: false }));
      setSecretErrors((prev) => ({ ...prev, [id]: undefined }));
    } catch (err) {
      setSecretErrors((prev) => ({ ...prev, [id]: err instanceof Error ? err.message : String(err) }));
    }
  }, []);

  const handleSelectModel = useCallback(async (id: ConnectionId, modelId: string) => {
    try {
      const next = await putSettings(id, { model: modelId });
      updateStatus(next);
      setModelErrors((prev) => ({ ...prev, [id]: undefined }));
    } catch (err) {
      setModelErrors((prev) => ({ ...prev, [id]: err instanceof Error ? err.message : String(err) }));
    }
  }, []);

  if (loadError) {
    return (
      <div className="p-6">
        <p role="alert" className="text-sm text-viz-status-critical">
          Couldn&rsquo;t load connections: {loadError}
        </p>
        <button
          type="button"
          className="dino-press mt-3 rounded-pill border border-border px-3 py-1 text-sm font-medium hover:bg-surface-secondary"
          onClick={loadAll}
        >
          Retry
        </button>
      </div>
    );
  }

  if (!statuses) {
    return (
      <div className="p-6">
        <p className="text-sm text-content-secondary">Loading connections…</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-[1000px] flex-col gap-8 px-6 py-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-[-0.05em]">Settings</h1>
        <p className="mt-1 max-w-[64ch] text-sm text-content-secondary">
          Configure every connection dino uses. Credentials are write-only — once saved, a key
          can only be replaced, never read back.
        </p>
      </header>

      <section aria-labelledby="connections-heading">
        <h2 id="connections-heading" className="text-lg font-semibold tracking-[-0.025em]">
          Connections
        </h2>
        <div className="flex flex-col divide-y divide-border-subtle">
          {CONNECTIONS_ORDER.map((meta) => {
            const status = statuses[meta.id];
            if (!status) return null;

            if (meta.id === "docs") {
              return (
                <div key={meta.id} className="flex flex-col gap-3">
                  <ConnectionSection
                    meta={meta}
                    status={status}
                    checking={!!checking[meta.id]}
                    errorExpanded={!!errorExpanded[meta.id]}
                    replacing={false}
                    testResult={testResults[meta.id]}
                    onTest={handleTest}
                    onToggleError={handleToggleError}
                    onToggleReplace={() => {}}
                    onReplaceSecret={() => {}}
                    onSelectModel={() => {}}
                  />
                  <DocsConnectionSection status={status} onSaved={updateStatus} />
                </div>
              );
            }

            const isAnthropic = meta.id === "anthropic";
            const isOpenAi = meta.id === "openai";
            const isTypesafe = meta.id === "typesafe";
            const selectedModelId = typeof status.settings.model === "string" ? status.settings.model : undefined;

            return (
              <ConnectionSection
                key={meta.id}
                meta={meta}
                status={status}
                checking={!!checking[meta.id]}
                errorExpanded={!!errorExpanded[meta.id]}
                replacing={!!replacing[meta.id]}
                secretError={secretErrors[meta.id]}
                testResult={testResults[meta.id]}
                modelOptions={isAnthropic ? ANTHROPIC_MODEL_OPTIONS : isOpenAi ? OPENAI_MODEL_OPTIONS : undefined}
                modelNotes={
                  isAnthropic
                    ? notesFor(ANTHROPIC_MODELS, selectedModelId ?? "")
                    : isOpenAi
                      ? notesFor(OPENAI_MODELS, selectedModelId ?? "")
                      : undefined
                }
                modelError={modelErrors[meta.id]}
                pinnedModelLabel={isTypesafe ? JEV_DEFAULT_MODEL : undefined}
                onTest={handleTest}
                onToggleError={handleToggleError}
                onToggleReplace={handleToggleReplace}
                onReplaceSecret={handleReplaceSecret}
                onSelectModel={handleSelectModel}
              />
            );
          })}
        </div>
      </section>

      <ThresholdControls />
    </div>
  );
}
