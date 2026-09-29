"use client";

import { useId, useState } from "react";
import { DEFAULT_THRESHOLDS, type ThresholdConfig, type QuestionThresholds } from "@/resolver/thresholds";
import { JEV_DEFAULT_MODEL } from "@/contracts";

/**
 * Power-user surface over the resolver's confidence gate (`src/resolver/
 * thresholds.ts`), seeded from `DEFAULT_THRESHOLDS` — H's placeholder
 * recommendations, not yet derived from a confidence-vs-accuracy curve (see
 * that file's own doc comment).
 *
 * There is no persisted settings field for this anywhere in E's API:
 * `typesafeSettingsSchema` is `z.object({}).strict()` (`src/connections/
 * providers/typesafe.ts`), and this package may not modify connections/,
 * add a route, or add a dependency to build one. That is a real gap between
 * the implementation spec (which asks for editable "threshold controls")
 * and what E shipped — flagged in the agent report rather than worked
 * around by reaching outside this package's owned paths. Until a settings
 * field exists, this control is honestly session-only: it previews the
 * surface and resets on reload, and says so.
 */

const QUESTION_LABELS: Record<keyof ThresholdConfig, string> = {
  mode: "Mode",
  rung: "Rung",
  continuity: "Continuity",
  scope: "Scope",
  slots: "Slot answers",
};

const QUESTION_ORDER = ["mode", "rung", "continuity", "scope", "slots"] as const;

function bandsFor(t: QuestionThresholds): string {
  return `Low: < ${t.runnerUp.toFixed(2)} · Medium: ${t.runnerUp.toFixed(2)}–${t.confidence.toFixed(2)} · High: ≥ ${t.confidence.toFixed(2)}`;
}

function ThresholdRow({
  question,
  value,
  onChange,
}: {
  question: keyof ThresholdConfig;
  value: QuestionThresholds;
  onChange: (next: QuestionThresholds) => void;
}) {
  const reactId = useId();
  const runnerUpId = `${reactId}-runnerUp`;
  const confidenceId = `${reactId}-confidence`;

  return (
    <div className="flex flex-col gap-1 border-b border-border-subtle py-3 last:border-b-0">
      <span className="text-sm font-medium">{QUESTION_LABELS[question]}</span>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-content-secondary" htmlFor={runnerUpId}>
          Runner-up
          <input
            id={runnerUpId}
            type="number"
            min={0}
            max={1}
            step={0.01}
            value={value.runnerUp}
            onChange={(e) => onChange({ ...value, runnerUp: Number(e.target.value) })}
            className="w-24 rounded-card-sm border border-border p-1.5 text-sm tabular-nums"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-content-secondary" htmlFor={confidenceId}>
          Confidence
          <input
            id={confidenceId}
            type="number"
            min={0}
            max={1}
            step={0.01}
            value={value.confidence}
            onChange={(e) => onChange({ ...value, confidence: Number(e.target.value) })}
            className="w-24 rounded-card-sm border border-border p-1.5 text-sm tabular-nums"
          />
        </label>
        <p className="text-xs text-content-tertiary">{bandsFor(value)}</p>
      </div>
    </div>
  );
}

export function ThresholdControls() {
  const [thresholds, setThresholds] = useState<ThresholdConfig>(DEFAULT_THRESHOLDS);

  const update = (question: keyof ThresholdConfig, next: QuestionThresholds) => {
    setThresholds((prev) => ({ ...prev, [question]: next }));
  };

  const reset = () => setThresholds(DEFAULT_THRESHOLDS);

  return (
    <section className="flex flex-col gap-3 rounded-card border border-border p-4" aria-labelledby="threshold-controls-heading">
      <div className="flex items-center gap-2">
        <h2 id="threshold-controls-heading" className="text-sm font-semibold">
          Confidence gate
        </h2>
        <span className="rounded-pill border border-viz-status-warning/30 bg-viz-status-warning/10 px-2 py-0.5 text-xs font-medium text-viz-status-warning">
          Experimental
        </span>
      </div>
      <p className="text-xs text-content-secondary">
        Gates whether the resolver trusts an answer enough to surface it, per question type.
        Seeded from placeholder defaults tuned against Typesafe model version{" "}
        <span className="font-mono">{JEV_DEFAULT_MODEL}</span> — not yet derived from a real
        confidence-vs-accuracy curve. These controls are not persisted anywhere in this POC;
        changes apply only to this browser tab and reset on reload.
      </p>
      <div>
        {QUESTION_ORDER.map((question) => (
          <ThresholdRow key={question} question={question} value={thresholds[question]} onChange={(next) => update(question, next)} />
        ))}
      </div>
      <div>
        <button
          type="button"
          className="dino-press rounded-pill border border-border px-3 py-1 text-sm font-medium hover:bg-surface-secondary"
          onClick={reset}
        >
          Reset to defaults
        </button>
      </div>
    </section>
  );
}
