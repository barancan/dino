import type { IntentCriteria } from "../../contracts/intent";
import { choice, type Questions } from "@typesafe-ai/sdk";
import { CONTINUITY, RUNGS } from "../../contracts/surface";
import type { IntentSet } from "../../contracts/intent";
import type { StateProjection } from "../../contracts/intent";
import type { AnyTool } from "../../contracts/tool";
import { describeScopeCandidates, NO_SCOPE } from "./scope";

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
/** Developer-supplied rung examples (principles.escalation.examples). */
export type RungExamples = Partial<Record<"text" | "card" | "takeover", readonly string[]>>;

/** The wire form the classifier accepts: plain JSON, present keys only. */
type CriteriaEntry = string | { [k: string]: string | string[] };

/**
 * Normalize a developer-facing IntentCriteria into the SDK's JSON entry type.
 * Optional keys are omitted rather than sent as undefined; arrays are copied so
 * a readonly developer array becomes a plain mutable JSON array.
 */
export function toCriteriaEntry(c: IntentCriteria): CriteriaEntry {
  if (typeof c === "string") return c;
  const out: { [k: string]: string | string[] } = { what: c.what };
  if (c.not_for) out.not_for = c.not_for;
  if (c.examples && c.examples.length) out.examples = [...c.examples];
  return out;
}

/**
 * Structured per the vendor's guidance for options a model keeps confusing: what
 * each covers, what belongs to a NEIGHBOUR instead, and example inputs. Generic
 * shapes here; the developer adds app-specific examples via escalation.examples.
 */
function rungCriteria(ex: RungExamples = {}): { [k: string]: { [k: string]: string | string[] } } {
  return {
    text: {
      what: "The answer is ONE fact, a yes/no, a single number, or one sentence. Nothing needs laying out.",
      not_for: "Anything whose answer is a list of several items, a table, or a set of numbers side by side.",
      examples: ["is X in stock", "how many of X are there", "when does X expire", ...(ex.text ?? [])],
    },
    card: {
      what: "The answer is a LIST of several items, a small table, or a few related numbers — a bounded panel added beside what is already shown.",
      not_for: "A single fact (that is text). A whole new screen or workflow (that is takeover).",
      examples: ["which items are running low", "show everything that expires soon", "list the options for X", ...(ex.card ?? [])],
    },
    takeover: {
      what: "The answer needs a NEW layout or a multi-step workflow that should replace or dominate the screen — planning, comparing many things, drafting.",
      not_for: "A list that fits beside the current view (that is card). A single fact (that is text).",
      examples: ["plan this week", "compare all the options and help me decide", "draft the full thing", ...(ex.takeover ?? [])],
    },
  };
}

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
  /** The configured tools this turn — their OWN `description`s build the scope
   *  question's criteria (task #22, `Docs/06-runtime-design.md` M5). Defaults to
   *  `[]` so existing callers that only cared about mode/rung keep compiling;
   *  with no tools every scope falls back to its bare label, the old behavior. */
  tools: readonly AnyTool[] = [],
  rungExamples?: RungExamples): Questions {
  const scopeCriteria = describeScopeCandidates(scopeCandidates, tools);
  const questions: Record<string, ReturnType<typeof choice>> = {
    mode: choice(
      "Which of the developer's intents best fits what the user wants next?",
      Object.fromEntries(intents.names.map((n) => [n, toCriteriaEntry(intents.criteria[n])])),
    ),
    rung: choice(
      "Classify the SHAPE of the answer: a single fact or one sentence is text; a list, a small table or a few numbers is card; a new layout or a multi-step workflow is takeover.",
      rungCriteria(rungExamples),
    ),
    continuity: choice("How does this relate to whatever is already on screen?", CONTINUITY_CRITERIA),
    scope: choice(
      "Which data scope, if any, does this concern?",
      Object.fromEntries(scopeCandidates.map((c) => [c, toCriteriaEntry(scopeCriteria[c] ?? c)])),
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
