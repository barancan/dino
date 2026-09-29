import viewerFixture from "../fixtures/viewer.json";
import issuesFixture from "../fixtures/issues.json";
import commentsFixture from "../fixtures/comments.json";
import projectsFixture from "../fixtures/projects.json";
import cyclesFixture from "../fixtures/cycles.json";
import {
  linearCommentSchema,
  linearCycleSchema,
  linearIssueSchema,
  linearProjectSchema,
  linearUserSchema,
} from "../schema";
import type { LinearGateway, LinearGatewayFilter } from "../gateway";
import { z } from "zod";

/**
 * "Recorded" Linear API responses, committed as JSON fixtures under
 * `fixtures/`. No live Linear workspace exists yet to record real traffic
 * against (see the handback report) — these are hand-built to match the
 * shapes this pack's `gateway.ts` normalizes real SDK responses into, and
 * are validated against the same Zod schemas the real gateway's output must
 * satisfy. They are tests, not a faked integration: the fixture gateway
 * implements the exact same `LinearGateway` interface production code does,
 * so `adapter.ts`, `mapping.ts`, and the API routes are exercised for real
 * against this data. Swapping to real recordings later is a fixture-file
 * change, not a code change.
 */
const viewer = linearUserSchema.parse(viewerFixture);
const issues = z.array(linearIssueSchema).parse(issuesFixture);
const comments = z.array(linearCommentSchema).parse(commentsFixture);
const projects = z.array(linearProjectSchema).parse(projectsFixture);
const cycles = z.array(linearCycleSchema).parse(cyclesFixture);

function matchesSince(updatedAt: string, since?: string): boolean {
  if (!since) return true;
  return new Date(updatedAt).getTime() >= new Date(since).getTime();
}

export function createFixtureGateway(): LinearGateway {
  return {
    async viewer() {
      return viewer;
    },

    async listIssues(filter: LinearGatewayFilter) {
      return issues.filter((issue) => {
        if (filter.teamId && issue.team.id !== filter.teamId) return false;
        if (filter.projectId && issue.project?.id !== filter.projectId) return false;
        if (filter.stateId && issue.state.id !== filter.stateId) return false;
        if (filter.assigneeId && issue.assignee?.id !== filter.assigneeId) return false;
        if (filter.labelId && !issue.labels.some((l) => l.id === filter.labelId)) return false;
        if (!matchesSince(issue.updatedAt, filter.since)) return false;
        return true;
      });
    },

    async listProjects(filter) {
      return projects.filter((p) => matchesSince(p.updatedAt, filter.since));
    },

    async listCycles(filter) {
      return cycles.filter(
        (c) => (!filter.teamId || c.teamId === filter.teamId) && matchesSince(c.updatedAt, filter.since),
      );
    },

    async listComments(filter) {
      return comments.filter((c) => matchesSince(c.updatedAt, filter.since));
    },

    async getIssue(id) {
      return issues.find((i) => i.id === id) ?? null;
    },

    async getComment(id) {
      return comments.find((c) => c.id === id) ?? null;
    },

    async getProject(id) {
      return projects.find((p) => p.id === id) ?? null;
    },

    async getCycle(id) {
      return cycles.find((c) => c.id === id) ?? null;
    },
  };
}
