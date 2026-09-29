import { choice } from "@typesafe-ai/sdk";
import type { SystemOneCaller } from "@/resolver";
import type { ComponentSpec } from "@/contracts/component";

export interface TierOneSelection {
  type: string;
  confidence: number;
  /** A strong runner-up (>0.25) per Docs/01-architecture.md — carried through
   *  so the composer's prompt can mention it as a real alternative rather
   *  than silently dropping the second-best match. */
  runnerUp: { type: string; confidence: number } | null;
}

const RUNNER_UP_THRESHOLD = 0.25;

/**
 * "Tier 1 first, always" (Agent F requirement 4): before generation, ask
 * whether an existing catalog primitive already fits, via a Jev `Choice` —
 * retrieval before generation, without exception (Docs/01-architecture.md,
 * "Tier 1 — Match"). This is advisory input to the composer's prompt, not a
 * hard constraint on what the tool call may emit: the surface engine's
 * injected `PatchValidator` is what actually rejects an unknown or
 * schema-invalid component type at apply time (`src/surface/README.md`), so
 * a low-confidence or failed Tier 1 call degrades to "no strong hint" rather
 * than blocking composition — Tier 3 synthesis is explicitly out of scope
 * for this package (requirement 6); the composer always has Tier 1 + Tier 2
 * available and never needs to fail outright just because this call did.
 *
 * Returns `null` on any resolver failure (network, timeout, unconfigured
 * Typesafe connection, malformed response) rather than throwing — the same
 * "failure is a value" discipline `resolveIntent` uses, because this is an
 * optional hint, not the composer's hot path.
 */
export async function selectTierOne(
  need: string,
  candidates: readonly ComponentSpec[],
  caller: SystemOneCaller,
  model: string,
): Promise<TierOneSelection | null> {
  if (candidates.length === 0) return null;

  const criteria = Object.fromEntries(candidates.map((c) => [c.type, c.description]));

  try {
    const result = await caller({
      state: { need },
      questions: {
        component: choice(
          "Which catalog component type best expresses this need? Descriptions are written for you, not a human — read them literally.",
          criteria,
        ),
      },
      model,
    });
    const answer = (result.answers as Record<string, unknown>).component as
      | { choice?: unknown; probabilities?: Record<string, number>; confidence?: unknown }
      | undefined;
    if (!answer || typeof answer.choice !== "string" || typeof answer.confidence !== "number") return null;
    if (!candidates.some((c) => c.type === answer.choice)) return null;

    const probs = answer.probabilities ?? {};
    let runnerUp: { type: string; confidence: number } | null = null;
    for (const [type, p] of Object.entries(probs)) {
      if (type === answer.choice) continue;
      if (p >= RUNNER_UP_THRESHOLD && (runnerUp === null || p > runnerUp.confidence)) {
        runnerUp = { type, confidence: p };
      }
    }

    return { type: answer.choice, confidence: answer.confidence, runnerUp };
  } catch {
    return null;
  }
}
