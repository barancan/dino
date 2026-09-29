"use client";

import type { ConnectionStatus, ConnectionId } from "@/contracts";
import { ConnectionRow } from "@/ui/settings/ConnectionRow";
import { SecretField } from "@/ui/settings/SecretField";
import { ModelPicker, type ModelOption } from "@/ui/settings/ModelPicker";
import { noopRenderContext } from "@/ui/lib/renderContext";
import type { ConnectionMeta } from "./connectionMeta";
import type { TestResult } from "./api";
import { toRowHealth } from "./health";

/**
 * One connection's full body — `ConnectionRow` + (for a secret-bearing
 * provider) `SecretField`, and for a model-bearing provider, `ModelPicker`.
 * Pure composition over C's primitives: every side effect (test, replace a
 * secret, save a model choice) is a callback prop resolved by `SettingsPage`,
 * which is the only place that talks to E's API. Nothing here holds a secret
 * past the `onReplaceSecret` call it forwards.
 */
export function ConnectionSection({
  meta,
  status,
  checking,
  errorExpanded,
  replacing,
  secretError,
  testResult,
  modelOptions,
  modelNotes,
  modelError,
  pinnedModelLabel,
  onTest,
  onToggleError,
  onToggleReplace,
  onReplaceSecret,
  onSelectModel,
}: {
  meta: ConnectionMeta;
  status: ConnectionStatus;
  checking: boolean;
  errorExpanded: boolean;
  replacing: boolean;
  secretError?: string;
  testResult?: TestResult;
  modelOptions?: readonly ModelOption[];
  modelNotes?: string;
  modelError?: string;
  /** Set for a connection whose model is pinned (Typesafe) — text only, no picker. */
  pinnedModelLabel?: string;
  onTest: (id: ConnectionId) => void;
  onToggleError: (id: ConnectionId, expanded: boolean) => void;
  onToggleReplace: (id: ConnectionId, replacing: boolean) => void;
  onReplaceSecret: (id: ConnectionId, value: string) => void;
  onSelectModel: (id: ConnectionId, modelId: string) => void;
}) {
  const rowCtx = noopRenderContext({
    emit: (action, payload) => {
      if (action === "test") onTest(meta.id);
      else if (action === "toggleError") onToggleError(meta.id, (payload as { errorExpanded: boolean }).errorExpanded);
    },
  });

  const secretCtx = noopRenderContext({
    emit: (action, payload) => {
      if (action === "toggleReplace") onToggleReplace(meta.id, (payload as { replacing: boolean }).replacing);
      else if (action === "replace") onReplaceSecret(meta.id, (payload as { value: string }).value);
    },
  });

  const modelCtx = noopRenderContext({
    emit: (action, payload) => {
      if (action === "select") onSelectModel(meta.id, (payload as { selectedId: string }).selectedId);
    },
  });

  const selectedModelId = typeof status.settings.model === "string" ? status.settings.model : undefined;

  return (
    <div className="flex flex-col gap-3 py-4">
      <div>
        <h3 className="text-base font-semibold">{meta.name}</h3>
        <p className="text-xs text-content-secondary">{meta.helpText}</p>
      </div>
      <ConnectionRow
        ctx={rowCtx}
        id={meta.id}
        name={meta.name}
        configured={status.configured}
        health={toRowHealth(status, checking)}
        maskedHint={status.maskedHint ?? undefined}
        lastCheckedAt={status.lastCheckedAt ?? undefined}
        lastError={status.lastError ?? undefined}
        errorExpanded={errorExpanded}
      />
      {testResult && (
        <p role="status" className={testResult.ok ? "text-xs text-viz-status-good" : "text-xs text-viz-status-critical"}>
          Test result: {testResult.detail}
        </p>
      )}
      {meta.hasSecret && (
        <SecretField
          ctx={secretCtx}
          id={meta.id}
          label={`${meta.name} API key`}
          configured={status.configured}
          maskedHint={status.maskedHint ?? undefined}
          replacing={replacing}
          error={secretError}
        />
      )}
      {modelOptions && modelOptions.length > 0 && selectedModelId && (
        <div className="flex flex-col gap-1">
          <ModelPicker
            ctx={modelCtx}
            id={`${meta.id}-model`}
            label={`Model for ${meta.name}`}
            options={[...modelOptions]}
            selectedId={selectedModelId}
          />
          {modelNotes && <p className="text-xs text-content-tertiary">{modelNotes}</p>}
          {modelError && (
            <p role="alert" className="text-xs text-viz-status-critical">
              {modelError}
            </p>
          )}
        </div>
      )}
      {pinnedModelLabel && (
        <p className="text-xs text-content-tertiary">Model: {pinnedModelLabel} — pinned, not user-selectable.</p>
      )}
    </div>
  );
}
