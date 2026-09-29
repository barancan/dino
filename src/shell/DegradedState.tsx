import Link from "next/link";
import type { IntentFailure } from "@/contracts/intent";

/**
 * "IntentFailure produces a real, legible degraded state — including
 * not_configured, which is what you will actually see today since no keys
 * exist." (What must be true when you are done.)
 *
 * Rendered inline in the transcript rail, next to the utterance/manipulation
 * that triggered it — never a full-page error, and never silently dropped.
 * The surface itself is untouched: a failed turn degrades THIS turn's
 * response, not what's already composed.
 */
const REASON_COPY: Record<IntentFailure["reason"], { title: string; body: string }> = {
  not_configured: {
    title: "Typesafe isn't connected",
    body: "Classification needs a Typesafe key. Add one in Settings, or keep using this as a plain text view.",
  },
  rate_limited: {
    title: "Rate limited",
    body: "Typesafe is throttling requests right now. Try again in a moment — nothing was silently retried on another model.",
  },
  timeout: {
    title: "That took too long",
    body: "The classification call timed out. Try again, or rephrase — nothing was silently substituted.",
  },
  invalid_response: {
    title: "Got an answer we couldn't use",
    body: "The classifier responded, but not in a shape this app trusts. Logged, not guessed at.",
  },
  network: {
    title: "Couldn't reach Typesafe",
    body: "A network error, not a rejection — check your connection or Typesafe's status.",
  },
};

export function DegradedState({ failure }: { failure: IntentFailure }) {
  const copy = REASON_COPY[failure.reason];
  return (
    <div role="alert" className="flex flex-col gap-1 rounded-card border border-border bg-surface-secondary p-3 text-sm">
      <p className="font-medium">{copy.title}</p>
      <p className="text-content-secondary">{copy.body}</p>
      {failure.reason === "not_configured" && (
        <Link href="/settings" className="mt-1 w-fit text-xs font-medium underline underline-offset-2">
          Open Settings
        </Link>
      )}
      {failure.detail && <p className="mt-1 text-xs text-content-tertiary">{failure.detail}</p>}
    </div>
  );
}
