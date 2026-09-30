"use client";

import type { TurnFailureReason } from "@dino/core";

/**
 * Failures degrade VISIBLY — never a silent fallback, never a blank screen
 * (Docs/decisions/0002-jev-direct.md). Rendered inline in the transcript
 * rail, next to the turn that produced it. Moved from
 * `feature/poc-implementation`'s `src/shell/DegradedState.tsx`, generalized
 * from `IntentFailure`'s five reasons to the full `TurnFailureReason` union
 * (composer-stage failures degrade visibly too, not just resolver ones).
 *
 * **Plain CSS, not Tailwind utilities** — must render in a host with no
 * Tailwind (`Docs/06-runtime-design.md`, "Fixing the four smells").
 */
const REASON_COPY: Record<TurnFailureReason, { title: string; body: string }> = {
  not_configured: {
    title: "Not connected yet",
    body: "This needs a model key configured on the server. Add one, or keep using this as a plain view.",
  },
  rate_limited: {
    title: "Rate limited",
    body: "The classifier is throttling requests right now. Try again in a moment — nothing was silently retried on another model.",
  },
  timeout: {
    title: "That took too long",
    body: "The classification call timed out. Try again, or rephrase — nothing was silently substituted.",
  },
  invalid_response: {
    title: "Got an answer we couldn't use",
    body: "The model responded, but not in a shape this app trusts. Logged, not guessed at.",
  },
  network: {
    title: "Couldn't reach the classifier",
    body: "A network error, not a rejection — check the connection or the provider's status.",
  },
  provider_unreachable: {
    title: "Couldn't reach the composer",
    body: "A network error talking to the model provider — nothing was silently substituted.",
  },
  refused: {
    title: "The model declined",
    body: "The composer declined to respond to this turn. Try rephrasing.",
  },
  truncated: {
    title: "Ran out of room",
    body: "The response was cut off before it finished. Try a narrower request.",
  },
  no_tool_call: {
    title: "No response produced",
    body: "The model answered without producing anything usable. There is no fallback — try again.",
  },
  tool_budget_exhausted: {
    title: "Too many steps",
    body: "This turn needed more tool calls or hit more errors than its budget allows. Try a narrower request.",
  },
  rung_restricted: {
    title: "Couldn't apply that safely",
    body: "The change this turn produced didn't fit where it was allowed to go. The canvas wasn't touched — try rephrasing.",
  },
};

export function DegradedState({ reason, detail }: { reason: TurnFailureReason; detail?: string }) {
  const copy = REASON_COPY[reason];
  return (
    <div role="alert" className="dino-degraded">
      <p className="dino-degraded-title">{copy.title}</p>
      <p className="dino-degraded-body">{copy.body}</p>
      {detail && <p className="dino-degraded-detail">{detail}</p>}
    </div>
  );
}
