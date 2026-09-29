/**
 * The task corpus for spec items 0 ("turns-to-action, against a hand-done
 * baseline"), 2 ("multi-turn episodes") and 2b ("task coverage breadth").
 *
 * "There is no scripted demo story... The task set is broad and drawn from
 * real work" (Docs/04-implementation-spec.md). Every task below is grounded
 * in the real fixtures Agent B shipped (DINO-101..107, cycle 4 "Wave 1",
 * project "dino POC", the docs vault) rather than invented entities — see
 * `src/packs/linear/fixtures/**` and `src/packs/docs/fixtures/vault/**`.
 * There is no live Linear or live docs connection configured in this
 * worktree (no `LINEAR_API_KEY`/`DOCS_ROOT` — see `Docs/connections.md`),
 * so "the real Linear and docs data" the spec asks for is, today, this
 * fixture set — the same fixture set the packs' own test suites are
 * written against, not a scripted narrative invented for this eval.
 *
 * The spec suggests "~20 five-turn tasks". With 7 fixture issues, one
 * cycle and one project, 20 tasks would mean padding with near-duplicates
 * that don't add real coverage — worse for the breadth claim than fewer,
 * distinct ones. This ships 10: the 5 categories the spec names as a floor
 * ("refine an issue, plan a cycle, chase an open question, triage the
 * attention queue, prepare an update"), each a real 5-turn episode, plus 5
 * more for breadth (2b) spanning COMPARE/SYNTHESIZE and the cheap LOCATE/
 * MONITOR rungs the ladder is supposed to favor. `evals/README.md` explains
 * how to add more — the moment a real Linear connection exists, this file
 * is where a full-size corpus (the real ~20+) belongs.
 */
import type { Mode } from "@/contracts/surface";

export type TaskCategory =
  | "refine-issue"
  | "plan-cycle"
  | "chase-open-question"
  | "triage-attention-queue"
  | "prepare-update"
  | "compare"
  | "synthesize"
  | "locate"
  | "monitor";

/**
 * A step in doing the SAME task by hand, directly in Linear's own UI, with
 * no dino involved. `turns` counts distinct user actions by the rubric in
 * `evals/corpus/baselines.ts` (a page navigation, a search/filter, a tab
 * switch, or a field edit — one each). `estimatedMinutes` is a reasoned
 * estimate from that same step list, NOT a stopwatch measurement — no human
 * operator ran these against a live Linear workspace in this environment.
 * See `evals/corpus/baselines.ts` for why, and what re-running this for
 * real requires.
 */
export interface HandDoneBaseline {
  steps: string[];
  turns: number;
  estimatedMinutes: number;
}

export interface PmTask {
  id: string;
  category: TaskCategory;
  title: string;
  /** What a real PM is trying to get done — the thing "gets you to an
   *  action faster" is measured against. */
  goal: string;
  /** The utterance for each turn, in order. Fed through the resolver for
   *  real; fed through the stub composer (clearly labeled) to exercise the
   *  turns-to-decision-ready / episode-completion math end to end. */
  turns: string[];
  /** Catalog component types that must all be present for the surface to
   *  hold "everything needed to act" on this task. Checked turn by turn —
   *  the first turn where all of these have appeared is
   *  turns-to-decision-ready. */
  requiredComponentTypes: string[];
  /** The gold mode for each turn's utterance — lets the episode runner also
   *  score per-turn resolver correctness, not just composer progress. */
  goldModes: Mode[];
  baseline: HandDoneBaseline;
}

export const PM_TASKS: PmTask[] = [
  {
    id: "refine-issue-102",
    category: "refine-issue",
    title: "Refine DINO-102 (docs adapter allowlist) before it ships",
    goal: "Get DINO-102 out of review with a clear next step, grounded in the actual allowlist boundary doc.",
    turns: [
      "Show me DINO-102",
      "Why is it still in review?",
      "Pull in the allowlist boundary note",
      "Draft a comment asking for an ETA",
      "Propose posting it",
    ],
    requiredComponentTypes: ["RecordList", "Timeline", "EvidencePanel", "DraftEditor", "ProposalCard"],
    goldModes: ["LOCATE", "INVESTIGATE", "SYNTHESIZE", "DRAFT", "LOCATE"],
    baseline: {
      steps: [
        "Open Linear, search for DINO-102",
        "Open the issue detail page",
        "Open the Activity tab to see the state history",
        "Switch to the docs tool, search for the allowlist note",
        "Read the allowlist note",
        "Switch back to Linear, open the comment box",
        "Type and post the ETA comment",
      ],
      turns: 7,
      estimatedMinutes: 6,
    },
  },
  {
    id: "plan-cycle-4",
    category: "plan-cycle",
    title: "Plan the rest of Wave 1 (cycle 4)",
    goal: "Know what's open, what's overloaded, and publish a plan for the remainder of the cycle.",
    turns: [
      "What's the health of Wave 1?",
      "What's still open in this cycle?",
      "Compare urgent issues against high-priority ones",
      "Draft the cycle plan note",
      "Propose sharing it",
    ],
    requiredComponentTypes: ["MetricTile", "RecordList", "CohortSplit", "DraftEditor", "ProposalCard"],
    goldModes: ["MONITOR", "LOCATE", "COMPARE", "DRAFT", "LOCATE"],
    baseline: {
      steps: [
        "Open Linear, open the Wave 1 cycle view",
        "Read the cycle progress chart",
        "Filter the cycle's issue list to unstarted/started",
        "Manually sort by priority to compare urgent vs high",
        "Open a doc or Slack draft to write the plan note",
        "Type the plan note",
        "Post/share it",
      ],
      turns: 7,
      estimatedMinutes: 8,
    },
  },
  {
    id: "chase-open-question-107",
    category: "chase-open-question",
    title: "Chase down why the eval run is flaky (DINO-107)",
    goal: "Find the open question, gather what's already known about it, and ask the right follow-up.",
    turns: [
      "Show me DINO-107",
      "What's the root cause behind the eval flakiness?",
      "Pull together every source on this",
      "Draft a comment asking Priya to confirm the repro",
      "Propose posting it",
    ],
    requiredComponentTypes: ["RecordList", "SourceTrace", "EvidencePanel", "DraftEditor", "ProposalCard"],
    goldModes: ["LOCATE", "INVESTIGATE", "SYNTHESIZE", "DRAFT", "LOCATE"],
    baseline: {
      steps: [
        "Open Linear, search for DINO-107",
        "Open the issue, read the description",
        "Scroll comments for any prior discussion",
        "Search docs/Slack for related notes",
        "Open the comment box",
        "Type and post the question",
      ],
      turns: 6,
      estimatedMinutes: 5,
    },
  },
  {
    id: "triage-attention-queue",
    category: "triage-attention-queue",
    title: "Triage this morning's attention queue",
    goal: "Work through what needs Baran's attention today, in the right order, and act on the top item.",
    turns: [
      "What needs my attention today?",
      "What's most urgent in there?",
      "Why is DINO-104 flagged?",
      "Assign DINO-104's follow-up to me",
      "What's next after that?",
    ],
    requiredComponentTypes: ["RecordList", "MetricTile", "SourceTrace", "ProposalCard"],
    goldModes: ["MONITOR", "LOCATE", "INVESTIGATE", "LOCATE", "MONITOR"],
    baseline: {
      steps: [
        "Open Linear's 'My Issues' / assigned view",
        "Manually scan for urgent, stale, and review-requested items (no ranking Linear surfaces for you)",
        "Open DINO-104 to see why it's stale",
        "Check its activity for the actual staleness reason",
        "Re-assign or comment on it",
        "Go back to the list and repeat for the next item",
      ],
      turns: 6,
      estimatedMinutes: 9,
    },
  },
  {
    id: "prepare-update",
    category: "prepare-update",
    title: "Prepare this week's dino POC status update",
    goal: "Produce a status update covering what shipped, what's blocked, and what's next.",
    turns: [
      "What happened this week in dino POC?",
      "Show me what's completed",
      "Pull together the current blockers",
      "Draft the update",
      "Propose sending it",
    ],
    requiredComponentTypes: ["DeltaList", "RecordList", "EvidencePanel", "DraftEditor", "ProposalCard"],
    goldModes: ["MONITOR", "LOCATE", "SYNTHESIZE", "DRAFT", "LOCATE"],
    baseline: {
      steps: [
        "Open the project view in Linear",
        "Scroll the activity feed for what changed this week",
        "Filter to Done to list completed issues",
        "Filter to blocked/stuck issues, read each one",
        "Open a doc or Slack draft",
        "Write the update by hand from what you just read",
        "Post/send it",
      ],
      turns: 7,
      estimatedMinutes: 10,
    },
  },
  {
    id: "compare-priority-issues",
    category: "compare",
    title: "Decide which ships first: DINO-104 or DINO-105",
    goal: "A side-by-side that actually answers the tradeoff, not two tabs open at once.",
    turns: ["DINO-104 vs DINO-105 — which is more at risk?", "Why is DINO-104 ahead?", "Draft a note recommending an order"],
    requiredComponentTypes: ["AttributeMatrix", "SourceTrace", "DraftEditor"],
    goldModes: ["COMPARE", "INVESTIGATE", "DRAFT"],
    baseline: {
      steps: [
        "Open DINO-104 in one tab",
        "Open DINO-105 in another tab",
        "Manually compare priority, state and dates by eye",
        "Write the recommendation by hand",
      ],
      turns: 4,
      estimatedMinutes: 5,
    },
  },
  {
    id: "synthesize-launch-plan",
    category: "synthesize",
    title: "What do we actually know about the launch plan?",
    goal: "One grounded answer instead of re-reading the doc and the issues separately.",
    turns: ["Pull together everything about the dino launch plan", "What's still unresolved in it?"],
    requiredComponentTypes: ["EvidencePanel", "RecordList"],
    goldModes: ["SYNTHESIZE", "LOCATE"],
    baseline: {
      steps: ["Open the launch plan doc", "Read it fully", "Cross-reference against open issues in Linear by hand"],
      turns: 3,
      estimatedMinutes: 6,
    },
  },
  {
    id: "locate-urgent-issue",
    category: "locate",
    title: "Find the one urgent issue",
    goal: "Rung one: a direct answer, no interface warranted.",
    turns: ["Which issue is priority urgent right now?"],
    requiredComponentTypes: [],
    goldModes: ["LOCATE"],
    baseline: { steps: ["Open Linear, filter by priority = Urgent"], turns: 2, estimatedMinutes: 1 },
  },
  {
    id: "locate-assignee",
    category: "locate",
    title: "Find who owns DINO-106",
    goal: "Rung one: a direct answer.",
    turns: ["Who's the assignee on DINO-106?"],
    requiredComponentTypes: [],
    goldModes: ["LOCATE"],
    baseline: { steps: ["Open Linear, search DINO-106, read the assignee field"], turns: 2, estimatedMinutes: 1 },
  },
  {
    id: "monitor-cold-start",
    category: "monitor",
    title: "Ambient cold start — what needs a look this morning",
    goal: "The workspace opens already composed, per the concept doc's 'never a blank box'.",
    turns: [],
    requiredComponentTypes: ["RecordList", "DeltaList"],
    goldModes: [],
    baseline: {
      steps: ["Open Linear", "Manually check My Issues, then the team's active cycle, then any @-mentions"],
      turns: 3,
      estimatedMinutes: 3,
    },
  },
];

export const FIVE_TURN_TASKS = PM_TASKS.filter((t) => t.turns.length === 5);
export const REQUIRED_CATEGORIES: TaskCategory[] = [
  "refine-issue",
  "plan-cycle",
  "chase-open-question",
  "triage-attention-queue",
  "prepare-update",
];
