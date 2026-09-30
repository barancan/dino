"use client";

import { useState } from "react";
import { useDino } from "./DinoProvider";
import { DegradedState } from "./DegradedState";

/**
 * Minimal default input + transcript rail + degraded state — optional; a
 * host can render its own UI against `useDino()` instead. Moved (markup
 * only) from `feature/poc-implementation`'s `src/shell/Shell.tsx`'s rail —
 * the loop itself lives in `DinoProvider`, not here.
 *
 * **Plain CSS, not Tailwind utilities** — must render in a host with no
 * Tailwind at all (`Docs/06-runtime-design.md`, "Fixing the four smells").
 */
export function DinoComposer<I extends string = string>() {
  const { transcript, submitUtterance } = useDino<I>();
  const [value, setValue] = useState("");

  return (
    <aside className="dino-composer" aria-label="Transcript">
      <div className="dino-composer-transcript">
        {transcript.length === 0 && <p className="dino-composer-empty">Ask a question, or click anything on the surface.</p>}
        {transcript.map((turn) => (
          <div key={turn.id} className="dino-composer-turn">
            <p className="dino-composer-turn-label">{turn.label}</p>
            {turn.status === "resolving" && <p className="dino-composer-status">Thinking…</p>}
            {turn.status === "composing" && <p className="dino-composer-status">Composing…</p>}
            {turn.status === "done" && <p className="dino-composer-status">Done.</p>}
            {turn.status === "failed" && turn.failure && <DegradedState reason={turn.failure.reason} detail={turn.failure.detail} />}
          </div>
        ))}
      </div>

      <form
        className="dino-composer-form"
        onSubmit={(e) => {
          e.preventDefault();
          submitUtterance(value);
          setValue("");
        }}
      >
        <label htmlFor="dino-utterance" className="dino-sr-only">
          Ask dino
        </label>
        <input
          id="dino-utterance"
          className="dino-composer-input"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Ask, or describe a change…"
        />
        <button type="submit" className="dino-composer-submit">
          Send
        </button>
      </form>
    </aside>
  );
}
