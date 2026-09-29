/**
 * One valid, minimal props object per catalog type, grounded in the real
 * Linear/docs fixtures (DINO-101..107, Priya/Baran, the allowlist boundary
 * note) rather than placeholder Lorem-ipsum. Shared by the accessibility
 * harness (renders every type through its real `ComponentSpec.render`) and
 * the stub composer (builds sample surfaces to exercise the episode runner).
 *
 * Every entry is checked against its own `propsSchema` in
 * `sample-props.test.ts` — if Agent C changes a schema, this fails loudly
 * instead of silently rendering something that would have failed validation
 * in the real reducer.
 */
export const SAMPLE_PROPS: Record<string, Record<string, unknown>> = {
  Prose: {
    blocks: [
      { kind: "heading", level: 2, text: "DINO-102 — Docs adapter allowlist" },
      { kind: "paragraph", inline: [{ text: "In review, opened by Baran." }] },
    ],
  },
  RecordList: {
    id: "list-1",
    caption: "Issues assigned to you",
    records: [
      { id: "issue-101", primary: "DINO-101", secondary: "Wire patch reducer to surface engine", badges: [{ label: "In Progress", status: "warning" }] },
      { id: "issue-102", primary: "DINO-102", secondary: "Docs adapter allowlist", badges: [{ label: "In Review", status: "warning" }] },
    ],
  },
  DeltaList: {
    id: "delta-1",
    caption: "What changed",
    items: [{ id: "d1", label: "DINO-106 moved to Done", delta: 1, since: "2026-09-27T09:00:00.000Z" }],
  },
  Timeline: {
    id: "timeline-1",
    caption: "DINO-102 history",
    subject: "DINO-102",
    events: [
      { id: "e1", at: "2026-09-19T09:00:00.000Z", title: "Started", actor: "Baran" },
      { id: "e2", at: "2026-09-25T09:00:00.000Z", title: "Moved to In Review", actor: "Baran" },
    ],
  },
  EvidencePanel: {
    id: "evidence-1",
    caption: "Allowlist boundary — what we know",
    excerpts: [
      {
        id: "ex1",
        snippet: "An empty or unconfigured allowlist indexes nothing.",
        source: { packId: "docs", recordId: "notes/sub/detail.md", label: "Allowlist boundary detail" },
        relevance: 0.9,
      },
    ],
  },
  AttributeMatrix: {
    id: "matrix-1",
    caption: "DINO-104 vs DINO-105",
    rowLabel: "Issue",
    columns: [{ key: "priority", label: "Priority" }, { key: "state", label: "State" }],
    rows: [
      { id: "issue-104", label: "DINO-104", values: { priority: "Urgent", state: "In Progress" } },
      { id: "issue-105", label: "DINO-105", values: { priority: "High", state: "Todo" } },
    ],
  },
  CohortSplit: {
    id: "cohort-1",
    caption: "Urgent vs high priority load",
    boundary: "priority >= High",
    metricLabel: "Open issues",
    leftLabel: "Urgent",
    rightLabel: "High",
    leftValue: 2,
    rightValue: 3,
    leftCount: 2,
    rightCount: 3,
  },
  MetricTile: {
    id: "metric-1",
    label: "Attention items",
    value: 4,
    delta: { value: 1, sinceLabel: "since yesterday" },
    status: "warning",
  },
  SourceTrace: {
    id: "trace-1",
    valueLabel: "DINO-104 flagged: blocking_others",
    chain: [{ id: "s1", label: "DINO-104 blocks DINO-103's export work", source: { packId: "linear", recordId: "issue-104", label: "DINO-104" } }],
  },
  DraftEditor: {
    id: "draft-1",
    label: "Comment on DINO-102",
    value: "Any ETA on this? Happy to help unblock.",
    target: "comment",
  },
  ProposalCard: {
    id: "proposal-1",
    actionId: "comment-102",
    summary: "Post: \"Any ETA on this? Happy to help unblock.\" on DINO-102",
    proposedAt: "2026-09-29T12:00:00.000Z",
    status: "proposed",
  },
  SecretField: { id: "secret-1", label: "Typesafe API key", configured: false },
  ConnectionRow: { id: "conn-1", name: "Typesafe", configured: false, health: "unknown" },
  FolderPicker: {
    id: "folder-1",
    root: "/vault",
    tree: [{ path: "/vault/Notes", name: "Notes", children: [{ path: "/vault/Notes/sub", name: "sub" }] }],
    selectedPaths: [],
  },
  ModelPicker: {
    id: "model-1",
    label: "Composer model",
    options: [{ id: "claude-test", label: "Claude (test)", isDefault: true }],
    selectedId: "claude-test",
  },
};

export function samplePropsFor(type: string): Record<string, unknown> {
  const props = SAMPLE_PROPS[type];
  if (!props) throw new Error(`no sample props registered for catalog type "${type}" — add one to evals/lib/sample-props.ts`);
  return props;
}
