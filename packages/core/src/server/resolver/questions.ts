import { choice, type Questions } from "@typesafe-ai/sdk";
import { CONTINUITY, RUNGS } from "../../contracts/surface";
import type { IntentSet } from "../../contracts/intent";
import type { StateProjection } from "../../contracts/intent";
import { NO_SCOPE } from "./scope";

/**
 * REWRITTEN from `feature/poc-implementation`'s `src/resolver/questions.ts`
 * (`Docs/06-runtime-design.md`, "What moves"): the old file hardcoded a
 * six-value `MODE_CRITERIA` (`LOCATE`/`MONITOR`/...) as a module constant.
 * That criteria map is now `intents.criteria` — the developer's own data,
 * captured once by `defineIntents()` and threaded in here — so `buildQuestions`
 * takes an `IntentSet<I>` instead of reading a hardcoded record.
 *
 * `RUNG_CRITERIA` is rewritten for THREE rungs (`text`/`card`/`takeover`),
 * not the old four (`text`/`inline`/`card`/`takeover`) — `inline` was
 * declared for a year and implemented nowhere (ADR 0009).
 */
const RUNG_CRITERIA: Record<(typeof RUNGS)[number], string> = {
  text: "A short plain-text answer fully satisfies this; no interface change is warranted.",
  card: "A bounded addition to the existing surface is warranted — extend what's already shown, not replace it.",
  takeover: "The response deserves the full canvas: a new or substantially different surface.",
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
 * multiple calls.
 *
 * Slot extraction is a closed-set Choice over the component types already
 * present on the surface, not open-vocabulary text extraction: Jev has no
 * generation primitive. A `slots.target` value is therefore always one of
 * the surface's own component types (or null), never an arbitrary string
 * lifted from the utterance.
 */
export function buildQuestions<I extends string>(
  intents: IntentSet<I>,
  projection: StateProjection<I>,
  scopeCandidates: readonly string[],
): Questions {
  const questions: Record<string, ReturnType<typeof choice>> = {
    mode: choice("Which of the developer's intents best fits what the user wants next?", intents.criteria),
    rung: choice("How much interface, if any, does responding to this deserve?", RUNG_CRITERIA),
    continuity: choice("How does this relate to whatever is already on screen?", CONTINUITY_CRITERIA),
    scope: choice(
      "Which data scope, if any, does this concern?",
      Object.fromEntries(
        scopeCandidates.map((c) => [c, c === NO_SCOPE ? "Not tied to any particular data scope." : null]),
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
