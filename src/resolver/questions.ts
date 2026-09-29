import { choice, type Questions } from "@typesafe-ai/sdk";
import { CONTINUITY, MODES, RUNGS } from "@/contracts/surface";
import type { StateProjection } from "@/contracts/intent";
import { NO_SCOPE } from "./scope";

/**
 * Descriptions written FOR THE MODEL, not for humans — same discipline the
 * component catalog uses for `ComponentSpec.description`
 * (Docs/04-implementation-spec.md, "the component model"). Jev selects over
 * these strings, so they must separate each label from its neighbours, not
 * read as documentation.
 */
const MODE_CRITERIA: Record<(typeof MODES)[number], string> = {
  LOCATE: "Find one specific existing record or entity by name, id, or a narrow filter.",
  MONITOR: "Track the ongoing status or health of something over time, e.g. a dashboard view.",
  INVESTIGATE: "Dig into why something is happening; explore evidence, detail, and causes.",
  COMPARE: "Compare two or more things against each other, side by side.",
  SYNTHESIZE: "Combine several disparate pieces of information into one answer.",
  DRAFT: "Produce new written text, such as a message, comment, or document body.",
};

const RUNG_CRITERIA: Record<(typeof RUNGS)[number], string> = {
  text: "A short plain-text answer fully satisfies this; no interface change is warranted.",
  inline: "A small inline UI affordance, contained within the current flow, fits.",
  card: "A dedicated card-sized surface component is warranted.",
  takeover: "The response deserves a full takeover surface, replacing the current view.",
};

const CONTINUITY_CRITERIA: Record<(typeof CONTINUITY)[number], string> = {
  extend: "This continues and adds to what is already on screen.",
  replace: "This should replace what is currently on screen.",
  beside: "This should appear alongside the current surface as a separate view.",
};

const NO_TARGET = "none";

/**
 * Builds the ONE batched request: mode, rung, continuity, scope, and — when
 * the surface has at least one component type to target — slot extraction,
 * as parallel questions in a single `systemOne` call. Never serialized into
 * multiple calls (Docs/04-implementation-spec.md, Agent D requirement 3).
 *
 * Slot extraction is a closed-set Choice over the component types already
 * present on the surface, not open-vocabulary text extraction: Jev's own
 * failure-mode page lists "Generation" as unsupported — "not trained to
 * generate text" (https://docs.typesafe.ai/model-jaggedness/jev-1.13). A
 * `slots.target` value is therefore always one of the surface's own component
 * types (or null), never an arbitrary string lifted from the utterance. This
 * is a design decision the spec left open; see the final report.
 */
export function buildQuestions(
  projection: StateProjection,
  scopeCandidates: readonly string[],
): Questions {
  // Question `instructions`/`criteria` are static text; the projection itself
  // is sent once as the request's shared `state` field (see jev-client.ts),
  // not repeated per question — `state` is a request-level field, not a
  // per-question one.
  const questions: Record<string, ReturnType<typeof choice>> = {
    mode: choice("Which mode best fits what the user wants next?", MODE_CRITERIA),
    rung: choice(
      "How much interface, if any, does responding to this deserve?",
      RUNG_CRITERIA,
    ),
    continuity: choice(
      "How does this relate to whatever is already on screen?",
      CONTINUITY_CRITERIA,
    ),
    scope: choice(
      "Which data scope, if any, does this concern?",
      Object.fromEntries(
        scopeCandidates.map((c) => [
          c,
          c === NO_SCOPE ? "Not tied to any particular data scope." : null,
        ]),
      ),
    ),
  };

  if (projection.componentTypes.length > 0) {
    questions.slot_target = choice(
      "Which on-screen component type, if any, is this about?",
      Object.fromEntries([
        ...projection.componentTypes.map((t): [string, null] => [t, null]),
        [NO_TARGET, "Not about any specific on-screen component."],
      ]),
    );
  }

  return questions;
}

export { NO_TARGET };
