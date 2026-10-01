"use client";

import { useState } from "react";
import { useDino } from "./DinoProvider";
import { DegradedState } from "./DegradedState";
import { Prose } from "./primitives/Prose";
import { ProposalCard } from "./primitives/ProposalCard";

/**
 * Minimal default input + transcript rail + degraded state — optional; a
 * host can render its own UI against `useDino()` instead. Moved (markup
 * only) from `feature/poc-implementation`'s `src/shell/Shell.tsx`'s rail —
 * the loop itself lives in `DinoProvider`, not here.
 *
 * M2: renders a `"prose"` turn (rung `text`) as a plain answer in the rail
 * via the starter `Prose` primitive — this is the ONE place `@dino/react`
 * reuses its own starter kit for something that isn't developer-authored,
 * since a `"prose"` frame's `blocks` are already structurally the exact
 * shape `Prose` expects (`contracts/frame.ts`'s `ProseBlock`). Renders an
 * `"offered"` turn with apply/dismiss — the runner-up affordance for
 * confidence in the offer band.
 *
 * M3: a standalone `"proposal"` frame renders as a `ProposalCard`
 * (`turn.proposalIds`); a `"prose"` turn's own proposals render as the SAME
 * cards, placed under the sentence as the approval surface the old
 * `inline` rung was ever meant to be (`turn.prose.proposalIds`). Both read
 * live status off `useDino().proposals` — never a frozen snapshot from the
 * moment the frame arrived, so a click's result (executed/failed/rejected)
 * shows immediately without a second turn.
 *
 * **Plain CSS, not Tailwind utilities** — must render in a host with no
 * Tailwind at all (`Docs/06-runtime-design.md`, "Fixing the four smells").
 */
export function DinoComposer<I extends string = string>() {
  const { transcript, proposals, submitUtterance, applyOffer, dismissOffer, approve, reject } = useDino<I>();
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
            {turn.status === "done" && !turn.prose && <p className="dino-composer-status">Done.</p>}
            {turn.status === "done" && turn.prose && (
              <>
                <Prose blocks={turn.prose.blocks} tone="default" />
                {turn.prose.proposalIds.length > 0 && (
                  <div className="dino-composer-proposal-chips">
                    {turn.prose.proposalIds.map((id) => {
                      const proposal = proposals[id];
                      if (!proposal) return null;
                      return <ProposalCard key={id} {...proposal} onApprove={() => approve(id)} onReject={() => reject(id)} />;
                    })}
                  </div>
                )}
              </>
            )}
            {turn.proposalIds && turn.proposalIds.length > 0 && (
              <div className="dino-composer-proposal-cards">
                {turn.proposalIds.map((id) => {
                  const proposal = proposals[id];
                  if (!proposal) return null;
                  return <ProposalCard key={id} {...proposal} onApprove={() => approve(id)} onReject={() => reject(id)} />;
                })}
              </div>
            )}
            {turn.status === "dismissed" && <p className="dino-composer-status">Dismissed.</p>}
            {turn.status === "offered" && (
              <div className="dino-composer-offer">
                <p className="dino-composer-status">dino has a suggested change — apply it?</p>
                <div className="dino-composer-offer-actions">
                  <button type="button" className="dino-composer-offer-apply" onClick={() => applyOffer(turn.id)}>
                    Apply
                  </button>
                  <button type="button" className="dino-composer-offer-dismiss" onClick={() => dismissOffer(turn.id)}>
                    Dismiss
                  </button>
                </div>
              </div>
            )}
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
