import { LinearClient } from "@linear/sdk";
import type { Issue as SdkIssue } from "@linear/sdk";
import type {
  LinearComment,
  LinearCycle,
  LinearIssue,
  LinearIssueRelationType,
  LinearProject,
  LinearState,
  LinearStateSpan,
} from "./schema";

/**
 * Everything the adapter needs from Linear, normalized to our own DTOs
 * (schema.ts) rather than `@linear/sdk`'s lazily-resolving class instances.
 *
 * Why a gateway seam at all: the SDK's `Issue.assignee` etc. are getters that
 * issue their own network calls (`LinearFetch<T>`), which makes both pagination
 * and testing awkward. Normalizing once here means the rest of the pack —
 * mapping, attention, change detection — never touches the SDK and can be
 * exercised against committed fixtures. The production implementation
 * (`createLinearGateway`) still calls the real API; only the seam is new.
 */
export interface LinearGatewayFilter {
  teamId?: string;
  projectId?: string;
  stateId?: string;
  assigneeId?: string;
  labelId?: string;
  /** ISO timestamp; only records updated at or after this. */
  since?: string;
}

export interface LinearGateway {
  /** The authenticated user, used as the "you" in attention rules. */
  viewer(): Promise<{ id: string; name: string }>;
  listIssues(filter: LinearGatewayFilter): Promise<LinearIssue[]>;
  listProjects(filter: Pick<LinearGatewayFilter, "since">): Promise<LinearProject[]>;
  listCycles(filter: Pick<LinearGatewayFilter, "teamId" | "since">): Promise<LinearCycle[]>;
  listComments(filter: Pick<LinearGatewayFilter, "since">): Promise<LinearComment[]>;
  getIssue(id: string): Promise<LinearIssue | null>;
  getComment(id: string): Promise<LinearComment | null>;
  getProject(id: string): Promise<LinearProject | null>;
  getCycle(id: string): Promise<LinearCycle | null>;
}

/** Linear paginates every connection at 50 by default; we page to completion
 * rather than silently truncating a workspace. */
const PAGE_SIZE = 100;

async function drain<T>(
  first: { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor?: string | null } },
  fetchNext: (after: string) => Promise<{
    nodes: T[];
    pageInfo: { hasNextPage: boolean; endCursor?: string | null };
  }>,
): Promise<T[]> {
  const out: T[] = [...first.nodes];
  let page = first;
  while (page.pageInfo.hasNextPage && page.pageInfo.endCursor) {
    page = await fetchNext(page.pageInfo.endCursor);
    out.push(...page.nodes);
  }
  return out;
}

function toState(state: { id: string; name: string; type: string } | undefined): LinearState {
  if (!state) {
    throw new Error("linear-gateway: issue is missing a workflow state");
  }
  const type = state.type as LinearState["type"];
  return { id: state.id, name: state.name, type };
}

/**
 * Extracts @-mentioned user ids from a comment's rendered markdown body.
 *
 * DESIGN DECISION (spec does not settle this): the canonical mention data lives
 * in the comment's ProseMirror `bodyData`, but the installed `@linear/sdk`
 * (97.x) does not surface `bodyData` on the `Comment` model — only the derived
 * `body` markdown string. Without a live workspace to inspect a real payload,
 * this falls back to matching Linear's markdown mention link convention,
 * `[@Name](mention://user/<id>)`, against `body`. If the real format differs,
 * this simply never matches — the rule fails closed (mentions are missed, not
 * fabricated), which is the safe direction for something ranking a person's
 * morning. Flagged in the handback report as needing verification against a
 * live workspace.
 */
const MENTION_PATTERN = /\[@[^\]]*\]\(mention:\/\/user\/([a-zA-Z0-9-]+)\)/g;

export function extractMentionedUserIds(body: string): string[] {
  const ids = new Set<string>();
  for (const match of body.matchAll(MENTION_PATTERN)) {
    const id = match[1];
    if (id) ids.add(id);
  }
  return [...ids];
}

type IssuesFilter = NonNullable<NonNullable<Parameters<LinearClient["issues"]>[0]>["filter"]>;
type ProjectsFilter = NonNullable<NonNullable<Parameters<LinearClient["projects"]>[0]>["filter"]>;
type CyclesFilter = NonNullable<NonNullable<Parameters<LinearClient["cycles"]>[0]>["filter"]>;
type CommentsFilter = NonNullable<NonNullable<Parameters<LinearClient["comments"]>[0]>["filter"]>;

export function createLinearGateway(apiKey: string): LinearGateway {
  const client = new LinearClient({ apiKey });

  async function stateHistoryOf(issue: SdkIssue): Promise<LinearStateSpan[]> {
    const first = await issue.stateHistory({ first: PAGE_SIZE });
    const nodes = await drain(first, (after) => issue.stateHistory({ first: PAGE_SIZE, after }));
    return Promise.all(
      nodes.map(async (span) => {
        const state = await span.state;
        if (!state) {
          throw new Error("linear-gateway: state-history span is missing its workflow state");
        }
        return {
          stateId: state.id,
          stateName: state.name,
          stateType: state.type as LinearStateSpan["stateType"],
          startedAt: span.startedAt.toISOString(),
          endedAt: span.endedAt ? span.endedAt.toISOString() : null,
        };
      }),
    );
  }

  async function relationsOf(
    issue: SdkIssue,
  ): Promise<{ type: LinearIssueRelationType; relatedIssueId: string }[]> {
    const first = await issue.relations({ first: PAGE_SIZE });
    const nodes = await drain(first, (after) => issue.relations({ first: PAGE_SIZE, after }));
    return nodes
      .filter((r): r is typeof r & { relatedIssueId: string } => typeof r.relatedIssueId === "string")
      .map((r) => ({ type: r.type as LinearIssueRelationType, relatedIssueId: r.relatedIssueId }));
  }

  async function labelsOf(issue: SdkIssue): Promise<{ id: string; name: string }[]> {
    const first = await issue.labels({ first: PAGE_SIZE });
    return drain(first, (after) => issue.labels({ first: PAGE_SIZE, after }));
  }

  async function subscriberIdsOf(issue: SdkIssue): Promise<string[]> {
    const first = await issue.subscribers({ first: PAGE_SIZE });
    const nodes = await drain(first, (after) => issue.subscribers({ first: PAGE_SIZE, after }));
    return nodes.map((u) => u.id);
  }

  return {
    async viewer() {
      const me = await client.viewer;
      return { id: me.id, name: me.name };
    },

    async listIssues(filter) {
      const graphqlFilter: IssuesFilter = {
        ...(filter.teamId ? { team: { id: { eq: filter.teamId } } } : {}),
        ...(filter.projectId ? { project: { id: { eq: filter.projectId } } } : {}),
        ...(filter.stateId ? { state: { id: { eq: filter.stateId } } } : {}),
        ...(filter.assigneeId ? { assignee: { id: { eq: filter.assigneeId } } } : {}),
        ...(filter.labelId ? { labels: { id: { eq: filter.labelId } } } : {}),
        ...(filter.since ? { updatedAt: { gte: filter.since } } : {}),
      };

      const first = await client.issues({ first: PAGE_SIZE, filter: graphqlFilter });
      const rawIssues = await drain(first, (after) =>
        client.issues({ first: PAGE_SIZE, after, filter: graphqlFilter }),
      );

      const out: LinearIssue[] = [];
      for (const issue of rawIssues) {
        const [state, assignee, creator, team, project, cycle, stateHistory, relations, subscriberIds, labels] =
          await Promise.all([
            issue.state,
            issue.assignee,
            issue.creator,
            issue.team,
            issue.project,
            issue.cycle,
            stateHistoryOf(issue),
            relationsOf(issue),
            subscriberIdsOf(issue),
            labelsOf(issue),
          ]);
        if (!team) {
          throw new Error(`linear-gateway: issue ${issue.id} has no team`);
        }
        out.push({
          id: issue.id,
          identifier: issue.identifier,
          title: issue.title,
          description: issue.description ?? undefined,
          url: issue.url,
          priority: issue.priority,
          priorityLabel: issue.priorityLabel,
          state: toState(state),
          assignee: assignee ? { id: assignee.id, name: assignee.name, email: assignee.email } : null,
          creator: creator ? { id: creator.id, name: creator.name, email: creator.email } : null,
          team: { id: team.id, key: team.key, name: team.name },
          project: project ? { id: project.id, name: project.name } : null,
          cycle: cycle ? { id: cycle.id, number: cycle.number, name: cycle.name ?? undefined } : null,
          labels,
          dueDate: issue.dueDate ?? null,
          createdAt: issue.createdAt.toISOString(),
          updatedAt: issue.updatedAt.toISOString(),
          startedAt: issue.startedAt ? issue.startedAt.toISOString() : null,
          completedAt: issue.completedAt ? issue.completedAt.toISOString() : null,
          canceledAt: issue.canceledAt ? issue.canceledAt.toISOString() : null,
          relations,
          subscriberIds,
          stateHistory,
        });
      }
      return out;
    },

    async listProjects(filter) {
      const graphqlFilter: ProjectsFilter = {
        ...(filter.since ? { updatedAt: { gte: filter.since } } : {}),
      };
      const first = await client.projects({ first: PAGE_SIZE, filter: graphqlFilter });
      const nodes = await drain(first, (after) =>
        client.projects({ first: PAGE_SIZE, after, filter: graphqlFilter }),
      );
      const out: LinearProject[] = [];
      for (const p of nodes) {
        const lead = await p.lead;
        out.push({
          id: p.id,
          name: p.name,
          description: p.description ?? undefined,
          state: p.state,
          url: p.url,
          targetDate: p.targetDate ?? null,
          createdAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
          leadId: lead ? lead.id : null,
        });
      }
      return out;
    },

    async listCycles(filter) {
      const graphqlFilter: CyclesFilter = {
        ...(filter.teamId ? { team: { id: { eq: filter.teamId } } } : {}),
        ...(filter.since ? { updatedAt: { gte: filter.since } } : {}),
      };
      const first = await client.cycles({ first: PAGE_SIZE, filter: graphqlFilter });
      const nodes = await drain(first, (after) =>
        client.cycles({ first: PAGE_SIZE, after, filter: graphqlFilter }),
      );
      return nodes.map((c) => ({
        id: c.id,
        number: c.number,
        name: c.name ?? undefined,
        teamId: c.teamId ?? "",
        startsAt: c.startsAt.toISOString(),
        endsAt: c.endsAt.toISOString(),
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      }));
    },

    async listComments(filter) {
      const graphqlFilter: CommentsFilter = {
        ...(filter.since ? { updatedAt: { gte: filter.since } } : {}),
      };
      const first = await client.comments({ first: PAGE_SIZE, filter: graphqlFilter });
      const nodes = await drain(first, (after) =>
        client.comments({ first: PAGE_SIZE, after, filter: graphqlFilter }),
      );
      const out: LinearComment[] = [];
      for (const c of nodes) {
        const [issue, user] = await Promise.all([c.issue, c.user]);
        out.push({
          id: c.id,
          issueId: issue ? issue.id : "",
          body: c.body,
          author: user ? { id: user.id, name: user.name, email: user.email } : null,
          createdAt: c.createdAt.toISOString(),
          updatedAt: c.updatedAt.toISOString(),
          url: c.url ?? "",
          mentionedUserIds: extractMentionedUserIds(c.body),
        });
      }
      return out;
    },

    async getIssue(id) {
      try {
        const issue = await client.issue(id);
        const [state, assignee, creator, team, project, cycle, stateHistory, relations, subscriberIds, labels] =
          await Promise.all([
            issue.state,
            issue.assignee,
            issue.creator,
            issue.team,
            issue.project,
            issue.cycle,
            stateHistoryOf(issue),
            relationsOf(issue),
            subscriberIdsOf(issue),
            labelsOf(issue),
          ]);
        if (!team) return null;
        return {
          id: issue.id,
          identifier: issue.identifier,
          title: issue.title,
          description: issue.description ?? undefined,
          url: issue.url,
          priority: issue.priority,
          priorityLabel: issue.priorityLabel,
          state: toState(state),
          assignee: assignee ? { id: assignee.id, name: assignee.name, email: assignee.email } : null,
          creator: creator ? { id: creator.id, name: creator.name, email: creator.email } : null,
          team: { id: team.id, key: team.key, name: team.name },
          project: project ? { id: project.id, name: project.name } : null,
          cycle: cycle ? { id: cycle.id, number: cycle.number, name: cycle.name ?? undefined } : null,
          labels,
          dueDate: issue.dueDate ?? null,
          createdAt: issue.createdAt.toISOString(),
          updatedAt: issue.updatedAt.toISOString(),
          startedAt: issue.startedAt ? issue.startedAt.toISOString() : null,
          completedAt: issue.completedAt ? issue.completedAt.toISOString() : null,
          canceledAt: issue.canceledAt ? issue.canceledAt.toISOString() : null,
          relations,
          subscriberIds,
          stateHistory,
        };
      } catch {
        return null;
      }
    },

    async getComment(id) {
      try {
        const c = await client.comment({ id });
        const [issue, user] = await Promise.all([c.issue, c.user]);
        return {
          id: c.id,
          issueId: issue ? issue.id : "",
          body: c.body,
          author: user ? { id: user.id, name: user.name, email: user.email } : null,
          createdAt: c.createdAt.toISOString(),
          updatedAt: c.updatedAt.toISOString(),
          url: c.url ?? "",
          mentionedUserIds: extractMentionedUserIds(c.body),
        };
      } catch {
        return null;
      }
    },

    async getProject(id) {
      try {
        const p = await client.project(id);
        const lead = await p.lead;
        return {
          id: p.id,
          name: p.name,
          description: p.description ?? undefined,
          state: p.state,
          url: p.url,
          targetDate: p.targetDate ?? null,
          createdAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
          leadId: lead ? lead.id : null,
        };
      } catch {
        return null;
      }
    },

    async getCycle(id) {
      try {
        const c = await client.cycle(id);
        return {
          id: c.id,
          number: c.number,
          name: c.name ?? undefined,
          teamId: c.teamId ?? "",
          startsAt: c.startsAt.toISOString(),
          endsAt: c.endsAt.toISOString(),
          createdAt: c.createdAt.toISOString(),
          updatedAt: c.updatedAt.toISOString(),
        };
      } catch {
        return null;
      }
    },
  };
}
