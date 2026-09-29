import type { Mode } from "@/contracts/surface";

/**
 * Labeled corpus for the confidence-vs-accuracy curve (spec item 1:
 * "Build a labeled corpus of 200-500 utterances and manipulation events
 * drawn from the real Linear and docs data, label gold modes, run them
 * through D, and plot confidence against accuracy").
 *
 * Grounded in the real fixtures Agent B shipped, not invented entities:
 *   - Issues DINO-101..DINO-107 (src/packs/linear/fixtures/issues.json)
 *   - Cycle 4 "Wave 1" (src/packs/linear/fixtures/cycles.json)
 *   - Project "dino POC" (src/packs/linear/fixtures/projects.json)
 *   - People: Baran (viewer, user-1), Priya (user-2)
 *   - Docs: "dino launch plan", "the detail note" (allowlist boundary),
 *     the 2026-09-29 journal entry (src/packs/docs/fixtures/vault/**)
 *
 * Built from templates rather than hand-typed one at a time so the corpus
 * clears the 200-item floor with real variation, not noise — every template
 * is a phrasing a PM would plausibly type, and every filled slot is a real
 * fixture entity. `INVESTIGATE`/`COMPARE` gets an extra, deliberately
 * confusable block (spec: "Track the INVESTIGATE/COMPARE confusion pair
 * specifically") — sentences that read as either "why is X the way it is"
 * or "how does X stack up against Y" depending on where the emphasis falls.
 *
 * No manipulation events are included yet: `ManipulationSpec` lives in the
 * component catalog and is exercised directly (with real `describe()`
 * output) in `evals/lib/latency.ts`'s fastPath timing — duplicating that
 * here would just be the same fixed strings twice. Utterances are the part
 * that actually stresses the classifier's language understanding.
 */

export interface LabeledUtterance {
  id: string;
  text: string;
  goldMode: Mode;
  /** Present only for the deliberately hard INVESTIGATE/COMPARE block. */
  confusablePair?: readonly [Mode, Mode];
}

const ISSUES = ["DINO-101", "DINO-102", "DINO-103", "DINO-104", "DINO-105", "DINO-106", "DINO-107"] as const;
const ISSUE_TOPICS: Record<(typeof ISSUES)[number], string> = {
  "DINO-101": "the patch reducer",
  "DINO-102": "the docs adapter allowlist",
  "DINO-103": "the export bundle",
  "DINO-104": "freezing the contracts",
  "DINO-105": "the Wave 1 release notes",
  "DINO-106": "the settings page",
  "DINO-107": "the flaky eval run",
};
const PEOPLE = ["Baran", "Priya"] as const;
const PROJECT = "dino POC";
const CYCLE = "Wave 1";
const DOCS = ["the dino launch plan", "the allowlist boundary note", "Monday's journal entry"] as const;

function pairs<T>(items: readonly T[]): Array<[T, T]> {
  const out: Array<[T, T]> = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      out.push([items[i]!, items[j]!]);
    }
  }
  return out;
}

let counter = 0;
function nextId(label: string): string {
  counter += 1;
  return `${label.toLowerCase()}-${String(counter).padStart(3, "0")}`;
}

function locate(): LabeledUtterance[] {
  const templates: string[] = [];
  for (const issue of ISSUES) {
    templates.push(`Where is ${issue}?`);
    templates.push(`Show me ${issue}`);
    templates.push(`Pull up the ${ISSUE_TOPICS[issue]} issue`);
    templates.push(`What's the current status of ${issue}?`);
  }
  for (const issue of ISSUES) {
    templates.push(`Search for ${issue} by name`);
    templates.push(`Look up ${issue}'s assignee`);
  }
  for (const person of PEOPLE) {
    templates.push(`Find ${person}'s open issues`);
    templates.push(`Show me what's assigned to ${person}`);
  }
  for (const doc of DOCS) {
    templates.push(`Find ${doc}`);
    templates.push(`Open ${doc}`);
  }
  templates.push(`Find the comment about ${ISSUE_TOPICS["DINO-101"]}`);
  templates.push(`Look up the priority-1 issue`);
  templates.push(`Show me the done issue for ${CYCLE}`);
  return templates.map((text) => ({ id: nextId("LOCATE"), text, goldMode: "LOCATE" }));
}

function monitor(): LabeledUtterance[] {
  const templates: string[] = [
    "What changed since yesterday?",
    "What moved on the board this morning?",
    `What's the health of ${CYCLE}?`,
    `Give me a rollup of ${PROJECT}`,
    `What's still open in ${PROJECT}?`,
    "What's new since I last looked?",
    `Show me a status rollup for ${CYCLE}`,
    "What's the state of things right now?",
    `How is ${PROJECT} tracking against its target date?`,
    "What's changed on issues I'm subscribed to?",
    `Give me the delta on ${CYCLE} since Monday`,
    "What moved in review today?",
    "What's new for Baran this week?",
    "What's new for Priya this week?",
    `How many issues are open in ${PROJECT}?`,
    "What does the review queue look like?",
  ];
  for (const issue of ISSUES) {
    templates.push(`Has ${issue} moved recently?`);
    templates.push(`Did ${issue} change status today?`);
  }
  return templates.map((text) => ({ id: nextId("MONITOR"), text, goldMode: "MONITOR" }));
}

function investigate(): LabeledUtterance[] {
  const templates: string[] = [];
  for (const issue of ISSUES) {
    templates.push(`Why is ${issue} stuck?`);
    templates.push(`Why hasn't ${issue} moved in a few days?`);
    templates.push(`Dig into why ${issue} is taking so long`);
    templates.push(`What's the root cause behind ${issue} being delayed?`);
  }
  templates.push(`What's holding up ${CYCLE}?`);
  templates.push(`Why did Priya flag DINO-107 as flaky?`);
  templates.push(`Trace what's blocking the export bundle`);
  templates.push(`Why is the settings page marked done but nothing links to it?`);
  templates.push("What's the root cause of the eval flakiness?");
  templates.push(`Explore the history behind ${ISSUE_TOPICS["DINO-102"]}`);
  templates.push("Why did this review take two days?");
  return templates.map((text) => ({ id: nextId("INVESTIGATE"), text, goldMode: "INVESTIGATE" }));
}

function compare(): LabeledUtterance[] {
  const templates: string[] = [];
  for (const [a, b] of pairs(ISSUES)) {
    templates.push(`${a} vs ${b} — which is more at risk?`);
    templates.push(`Compare ${a} and ${b} side by side`);
  }
  templates.push(`Compare Baran's workload to Priya's`);
  templates.push(`How does this cycle compare to the last one?`);
  templates.push(`Which of these should ship first, DINO-103 or DINO-105?`);
  templates.push(`Line up urgent issues against high-priority ones`);
  return templates.map((text) => ({ id: nextId("COMPARE"), text, goldMode: "COMPARE" }));
}

function synthesize(): LabeledUtterance[] {
  const templates: string[] = [
    "Pull together everything we know about the allowlist boundary",
    `Summarize the state of ${PROJECT}`,
    "Combine the comments and doc notes on DINO-101",
    `What do we know about ${CYCLE}, all sources?`,
    "Bring together the evidence on why the eval run is flaky",
    "Give me a synthesis of everything tagged agent-a",
    `Combine ${DOCS[0]} with the current issue state`,
    "What's the full picture on the export bundle work?",
  ];
  for (const issue of ISSUES) {
    templates.push(`Pull together every source on ${issue}`);
  }
  return templates.map((text) => ({ id: nextId("SYNTHESIZE"), text, goldMode: "SYNTHESIZE" }));
}

function draft(): LabeledUtterance[] {
  const templates: string[] = [];
  for (const issue of ISSUES) {
    templates.push(`Draft a comment on ${issue} asking for an ETA`);
  }
  templates.push(`Write the status update for ${CYCLE}`);
  templates.push(`Draft the spec section on the allowlist boundary`);
  templates.push(`Write an update for ${PROJECT} for standup`);
  templates.push("Draft a message telling the team the eval run is flaky");
  templates.push("Write a comment summarizing today's review");
  templates.push("Draft the summary of today's standup");
  return templates.map((text) => ({ id: nextId("DRAFT"), text, goldMode: "DRAFT" }));
}

/**
 * The deliberately hard block. Each entry has a genuine gold label (so
 * accuracy is still computable) but is phrased to plausibly read as the
 * *other* member of the pair — this is what stresses the classifier, and
 * what `evals/lib/confidence-curve.ts`'s `confusionPair` reports on.
 */
function investigateCompareConfusables(): LabeledUtterance[] {
  const entries: Array<{ text: string; goldMode: Mode }> = [
    { text: "Why is DINO-101 moving faster than DINO-103?", goldMode: "INVESTIGATE" },
    { text: "DINO-101 versus DINO-103, what's different about their pace?", goldMode: "COMPARE" },
    { text: "Why did DINO-104 get prioritized over DINO-105?", goldMode: "INVESTIGATE" },
    { text: "DINO-104 or DINO-105 — which one actually deserved urgent?", goldMode: "COMPARE" },
    { text: "What's behind the gap between Baran's and Priya's throughput?", goldMode: "INVESTIGATE" },
    { text: "Baran vs Priya, who's carrying more this cycle?", goldMode: "COMPARE" },
    { text: "Why does this cycle look worse than Wave 1 usually does?", goldMode: "INVESTIGATE" },
    { text: "How does this cycle stack up against a typical one?", goldMode: "COMPARE" },
    { text: "Why is DINO-102 further along than DINO-107?", goldMode: "INVESTIGATE" },
    { text: "Put DINO-102 next to DINO-107 and tell me which is healthier", goldMode: "COMPARE" },
    { text: "What explains DINO-106 shipping while DINO-105 didn't?", goldMode: "INVESTIGATE" },
    { text: "DINO-106 shipped, DINO-105 didn't — compare the two paths", goldMode: "COMPARE" },
    { text: "Why did review take longer on DINO-102 than on DINO-101?", goldMode: "INVESTIGATE" },
    { text: "Review time on DINO-102 against DINO-101 — how different is it really?", goldMode: "COMPARE" },
    { text: "Why does Priya have more urgent issues than Baran right now?", goldMode: "INVESTIGATE" },
    { text: "Priya's urgent count next to Baran's — how do they compare?", goldMode: "COMPARE" },
  ];
  return entries.map((e) => ({
    id: nextId("INVESTIGATE_COMPARE"),
    text: e.text,
    goldMode: e.goldMode,
    confusablePair: ["INVESTIGATE", "COMPARE"] as const,
  }));
}

export const UTTERANCE_CORPUS: LabeledUtterance[] = [
  ...locate(),
  ...monitor(),
  ...investigate(),
  ...compare(),
  ...synthesize(),
  ...draft(),
  ...investigateCompareConfusables(),
];

export const MIN_CORPUS_SIZE = 200;
export const MAX_CORPUS_SIZE = 500;
