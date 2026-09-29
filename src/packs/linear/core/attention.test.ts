import { describe, expect, it } from "vitest";
import { computeAttention } from "./attention";
import { issueToRecord } from "../mapping";
import type { LinearComment, LinearIssue } from "../schema";

const NOW = "2026-09-29T12:00:00.000Z";
const VIEWER = "user-1";
const OTHER = "user-2";

function issue(overrides: Partial<LinearIssue> & { id: string }): LinearIssue {
  return {
    identifier: `DINO-${overrides.id}`,
    title: `Issue ${overrides.id}`,
    url: `https://linear.app/dino/issue/${overrides.id}`,
    priority: 2,
    priorityLabel: "High",
    state: { id: "state-todo", name: "Todo", type: "unstarted" },
    assignee: { id: VIEWER, name: "Baran" },
    creator: { id: OTHER, name: "Priya" },
    team: { id: "team-1", key: "DINO", name: "Engineering" },
    project: null,
    cycle: null,
    labels: [],
    dueDate: null,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    startedAt: null,
    completedAt: null,
    canceledAt: null,
    relations: [],
    subscriberIds: [],
    stateHistory: [],
    ...overrides,
  };
}

function recordsOf(issues: LinearIssue[]): Map<string, ReturnType<typeof issueToRecord>> {
  return new Map(issues.map((i) => [i.id, issueToRecord(i)]));
}

describe("computeAttention — table test, one case per rule", () => {
  it("fires 'assigned' for any open issue assigned to the viewer", () => {
    const issues = [issue({ id: "1", assignee: { id: VIEWER, name: "Baran" } })];
    const items = computeAttention(issues, [], recordsOf(issues), { viewerId: VIEWER, now: NOW });
    expect(items).toHaveLength(1);
    expect(items[0]?.rules).toContain("assigned");
  });

  it("never fires 'assigned' for a closed issue, even if assigned to the viewer", () => {
    const issues = [
      issue({
        id: "1",
        assignee: { id: VIEWER, name: "Baran" },
        state: { id: "state-done", name: "Done", type: "completed" },
      }),
    ];
    const items = computeAttention(issues, [], recordsOf(issues), { viewerId: VIEWER, now: NOW });
    expect(items).toHaveLength(0);
  });

  it("fires 'mentioned' when the viewer is @-mentioned in a comment on an open issue", () => {
    const issues = [issue({ id: "1", assignee: { id: OTHER, name: "Priya" } })];
    const comments: LinearComment[] = [
      {
        id: "c1",
        issueId: "1",
        body: "cc [@Baran](mention://user/user-1)",
        author: { id: OTHER, name: "Priya" },
        createdAt: "2026-09-27T00:00:00.000Z",
        updatedAt: "2026-09-27T00:00:00.000Z",
        url: "https://linear.app/dino/issue/1#c1",
        mentionedUserIds: [VIEWER],
      },
    ];
    const items = computeAttention(issues, comments, recordsOf(issues), { viewerId: VIEWER, now: NOW });
    expect(items).toHaveLength(1);
    expect(items[0]?.rules).toContain("mentioned");
    expect(items[0]?.since).toBe("2026-09-27T00:00:00.000Z");
  });

  it("fires 'review_requested' for an open issue assigned to the viewer sitting in a review-shaped state", () => {
    const issues = [
      issue({
        id: "1",
        assignee: { id: VIEWER, name: "Baran" },
        state: { id: "state-review", name: "In Review", type: "started" },
        updatedAt: "2026-09-28T00:00:00.000Z",
        stateHistory: [
          {
            stateId: "state-review",
            stateName: "In Review",
            stateType: "started",
            startedAt: "2026-09-28T00:00:00.000Z",
            endedAt: null,
          },
        ],
      }),
    ];
    const items = computeAttention(issues, [], recordsOf(issues), { viewerId: VIEWER, now: NOW });
    expect(items[0]?.rules).toContain("review_requested");
  });

  it("fires 'blocking_others' when the viewer's issue blocks an issue assigned to someone else", () => {
    const issues = [
      issue({ id: "1", assignee: { id: VIEWER, name: "Baran" }, relations: [{ type: "blocks", relatedIssueId: "2" }] }),
      issue({ id: "2", assignee: { id: OTHER, name: "Priya" } }),
    ];
    const items = computeAttention(issues, [], recordsOf(issues), { viewerId: VIEWER, now: NOW });
    const blocker = items.find((i) => i.record.id === "1");
    expect(blocker?.rules).toContain("blocking_others");
  });

  it("does not fire 'blocking_others' when the blocked issue is also the viewer's own", () => {
    const issues = [
      issue({ id: "1", assignee: { id: VIEWER, name: "Baran" }, relations: [{ type: "blocks", relatedIssueId: "2" }] }),
      issue({ id: "2", assignee: { id: VIEWER, name: "Baran" } }),
    ];
    const items = computeAttention(issues, [], recordsOf(issues), { viewerId: VIEWER, now: NOW });
    const blocker = items.find((i) => i.record.id === "1");
    expect(blocker?.rules).not.toContain("blocking_others");
  });

  it("fires 'stale_in_progress' once a started issue has sat without an update past the threshold", () => {
    const issues = [
      issue({
        id: "1",
        assignee: { id: VIEWER, name: "Baran" },
        state: { id: "state-started", name: "In Progress", type: "started" },
        updatedAt: "2026-09-20T00:00:00.000Z",
        stateHistory: [
          {
            stateId: "state-started",
            stateName: "In Progress",
            stateType: "started",
            startedAt: "2026-09-20T00:00:00.000Z",
            endedAt: null,
          },
        ],
      }),
    ];
    const items = computeAttention(issues, [], recordsOf(issues), {
      viewerId: VIEWER,
      now: NOW,
      thresholds: { staleInProgressDays: 3 },
    });
    expect(items[0]?.rules).toContain("stale_in_progress");
  });

  it("does not fire 'stale_in_progress' when still under the threshold", () => {
    const issues = [
      issue({
        id: "1",
        assignee: { id: VIEWER, name: "Baran" },
        state: { id: "state-started", name: "In Progress", type: "started" },
        updatedAt: "2026-09-29T00:00:00.000Z",
        stateHistory: [
          {
            stateId: "state-started",
            stateName: "In Progress",
            stateType: "started",
            startedAt: "2026-09-29T00:00:00.000Z",
            endedAt: null,
          },
        ],
      }),
    ];
    const items = computeAttention(issues, [], recordsOf(issues), {
      viewerId: VIEWER,
      now: NOW,
      thresholds: { staleInProgressDays: 3 },
    });
    expect(items[0]?.rules).not.toContain("stale_in_progress");
  });

  it("fires 'stale_in_review' once a review-shaped state has been sat in past its own threshold", () => {
    const issues = [
      issue({
        id: "1",
        assignee: { id: VIEWER, name: "Baran" },
        state: { id: "state-review", name: "In Review", type: "started" },
        updatedAt: "2026-09-26T00:00:00.000Z",
        stateHistory: [
          {
            stateId: "state-review",
            stateName: "In Review",
            stateType: "started",
            startedAt: "2026-09-26T00:00:00.000Z",
            endedAt: null,
          },
        ],
      }),
    ];
    const items = computeAttention(issues, [], recordsOf(issues), {
      viewerId: VIEWER,
      now: NOW,
      thresholds: { staleInReviewDays: 2 },
    });
    expect(items[0]?.rules).toContain("stale_in_review");
  });

  it("fires 'due_soon_no_activity' when the due date is imminent and nothing has moved recently", () => {
    const issues = [
      issue({
        id: "1",
        assignee: { id: VIEWER, name: "Baran" },
        dueDate: "2026-09-30",
        updatedAt: "2026-09-25T00:00:00.000Z",
      }),
    ];
    const items = computeAttention(issues, [], recordsOf(issues), {
      viewerId: VIEWER,
      now: NOW,
      thresholds: { dueSoonDays: 2, dueSoonInactivityDays: 1 },
    });
    expect(items[0]?.rules).toContain("due_soon_no_activity");
  });

  it("does not fire 'due_soon_no_activity' when there was recent activity", () => {
    const issues = [
      issue({
        id: "1",
        assignee: { id: VIEWER, name: "Baran" },
        dueDate: "2026-09-30",
        updatedAt: "2026-09-29T11:00:00.000Z",
      }),
    ];
    const items = computeAttention(issues, [], recordsOf(issues), {
      viewerId: VIEWER,
      now: NOW,
      thresholds: { dueSoonDays: 2, dueSoonInactivityDays: 1 },
    });
    expect(items[0]?.rules).not.toContain("due_soon_no_activity");
  });

  it("every emitted item carries every rule that fired, and rank reflects staleness magnitude", () => {
    const stale = issue({
      id: "1",
      assignee: { id: VIEWER, name: "Baran" },
      state: { id: "state-started", name: "In Progress", type: "started" },
      updatedAt: "2026-09-15T00:00:00.000Z",
      stateHistory: [
        {
          stateId: "state-started",
          stateName: "In Progress",
          stateType: "started",
          startedAt: "2026-09-15T00:00:00.000Z",
          endedAt: null,
        },
      ],
    });
    const fresh = issue({ id: "2", assignee: { id: VIEWER, name: "Baran" } });
    const issues = [stale, fresh];
    const items = computeAttention(issues, [], recordsOf(issues), { viewerId: VIEWER, now: NOW });
    const staleItem = items.find((i) => i.record.id === "1");
    const freshItem = items.find((i) => i.record.id === "2");
    expect(staleItem?.rules).toEqual(expect.arrayContaining(["assigned", "stale_in_progress"]));
    expect(freshItem?.rules).toEqual(["assigned"]);
    expect(staleItem!.rank).toBeGreaterThan(freshItem!.rank);
    // Sorted descending by rank.
    expect(items[0]?.record.id).toBe("1");
  });

  it("is deterministic: identical input always produces identical output", () => {
    const issues = [issue({ id: "1", assignee: { id: VIEWER, name: "Baran" } })];
    const a = computeAttention(issues, [], recordsOf(issues), { viewerId: VIEWER, now: NOW });
    const b = computeAttention(issues, [], recordsOf(issues), { viewerId: VIEWER, now: NOW });
    expect(a).toEqual(b);
  });
});
