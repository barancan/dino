import { describe, expect, it } from "vitest";
import { commentToRecord, cycleToRecord, issueToRecord, projectToRecord } from "./mapping";
import type { LinearComment, LinearCycle, LinearIssue, LinearProject } from "./schema";

const issue: LinearIssue = {
  id: "issue-1",
  identifier: "DINO-1",
  title: "Test issue",
  description: "desc",
  url: "https://linear.app/dino/issue/DINO-1",
  priority: 2,
  priorityLabel: "High",
  state: { id: "state-1", name: "In Progress", type: "started" },
  assignee: { id: "user-1", name: "Baran" },
  creator: { id: "user-2", name: "Priya" },
  team: { id: "team-1", key: "DINO", name: "Engineering" },
  project: { id: "project-1", name: "dino" },
  cycle: { id: "cycle-1", number: 1 },
  labels: [{ id: "label-1", name: "bug" }],
  dueDate: null,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-02T00:00:00.000Z",
  startedAt: "2026-09-01T12:00:00.000Z",
  completedAt: null,
  canceledAt: null,
  relations: [
    { type: "blocks", relatedIssueId: "issue-2" },
    { type: "related", relatedIssueId: "issue-3" },
  ],
  subscriberIds: ["user-1"],
  stateHistory: [],
};

describe("linear mapping", () => {
  it("maps an issue to a DataRecord with a resolvable source URL", () => {
    const record = issueToRecord(issue);
    expect(record.id).toBe("issue-1");
    expect(record.packId).toBe("linear");
    expect(record.kind).toBe("issue");
    expect(record.title).toContain("DINO-1");
    expect(record.source).toEqual({
      packId: "linear",
      recordId: "issue-1",
      label: "DINO-1",
      href: "https://linear.app/dino/issue/DINO-1",
    });
    expect(record.fields.assigneeId).toBe("user-1");
    expect(record.fields.blockingIds).toEqual(["issue-2"]);
    expect(record.fields.relatedIds).toEqual(["issue-3"]);
  });

  it("maps a comment, truncating a long body into the title", () => {
    const comment: LinearComment = {
      id: "comment-1",
      issueId: "issue-1",
      body: "x".repeat(200),
      author: { id: "user-1", name: "Baran" },
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
      url: "https://linear.app/dino/issue/DINO-1#comment-1",
      mentionedUserIds: [],
    };
    const record = commentToRecord(comment);
    expect(record.kind).toBe("comment");
    expect(record.title.length).toBeLessThanOrEqual(80);
    expect(record.fields.issueId).toBe("issue-1");
  });

  it("maps a project", () => {
    const project: LinearProject = {
      id: "project-1",
      name: "dino",
      description: "poc",
      state: "started",
      url: "https://linear.app/dino/project/dino",
      targetDate: null,
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
      leadId: "user-2",
    };
    const record = projectToRecord(project);
    expect(record.kind).toBe("project");
    expect(record.title).toBe("dino");
  });

  it("maps a cycle, falling back to a synthesized title when unnamed", () => {
    const cycle: LinearCycle = {
      id: "cycle-1",
      number: 4,
      teamId: "team-1",
      startsAt: "2026-09-01T00:00:00.000Z",
      endsAt: "2026-09-14T00:00:00.000Z",
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    };
    const record = cycleToRecord(cycle);
    expect(record.title).toBe("Cycle 4");
    expect(record.source.href).toBeUndefined();
  });
});
