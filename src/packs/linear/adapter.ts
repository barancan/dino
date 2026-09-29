import type { CredentialStore } from "@/contracts/credentials";
import type { DataAdapter, DataQuery, DataRecord } from "@/contracts/pack";
import { createLinearGateway, type LinearGateway } from "./gateway";
import { commentToRecord, cycleToRecord, issueToRecord, projectToRecord } from "./mapping";

export interface LinearAdapterDeps {
  credentialStore: CredentialStore;
  /** Overridable for tests — defaults to the real `@linear/sdk`-backed
   *  gateway. Tests pass `createFixtureGateway` instead; production code
   *  never sets this. */
  gatewayFactory?: (apiKey: string) => LinearGateway;
}

const KINDS = ["issue", "project", "cycle", "comment"] as const;
type Kind = (typeof KINDS)[number];

function isKnownKind(kind: string | undefined): kind is Kind {
  return kind !== undefined && (KINDS as readonly string[]).includes(kind);
}

function textFilter(records: DataRecord[], text: string): DataRecord[] {
  const needle = text.toLowerCase();
  return records.filter((r) => {
    const description = typeof r.fields.description === "string" ? r.fields.description : "";
    const body = typeof r.fields.body === "string" ? r.fields.body : "";
    return (
      r.title.toLowerCase().includes(needle) ||
      description.toLowerCase().includes(needle) ||
      body.toLowerCase().includes(needle)
    );
  });
}

function applyLimit(records: DataRecord[], limit: number | undefined): DataRecord[] {
  return typeof limit === "number" ? records.slice(0, limit) : records;
}

function stringFilter(filters: Record<string, unknown> | undefined, key: string): string | undefined {
  const v = filters?.[key];
  return typeof v === "string" ? v : undefined;
}

/**
 * Real Linear API, no mocks — see `gateway.ts`. Credentials and settings come
 * from `CredentialStore` exclusively; never `process.env`.
 *
 * `DataAdapter.fetch`/`get` never swallow a failed request into `[]`/`null`:
 * an unconfigured connection or a rejected gateway call throws, so a broken
 * integration is visible rather than silently empty (hard constraint:
 * "Failures surface").
 */
export function createLinearAdapter(deps: LinearAdapterDeps): DataAdapter {
  const gatewayFactory = deps.gatewayFactory ?? createLinearGateway;
  let cachedGateway: LinearGateway | null = null;

  async function gateway(): Promise<LinearGateway> {
    if (cachedGateway) return cachedGateway;
    const apiKey = await deps.credentialStore.readSecret("linear");
    if (!apiKey) {
      throw new Error(
        "linear adapter: the linear connection is not configured (CredentialStore.readSecret returned null)",
      );
    }
    cachedGateway = gatewayFactory(apiKey);
    return cachedGateway;
  }

  async function fetchIssues(query: DataQuery): Promise<DataRecord[]> {
    const gw = await gateway();
    const issues = await gw.listIssues({
      teamId: stringFilter(query.filters, "team"),
      projectId: stringFilter(query.filters, "project"),
      stateId: stringFilter(query.filters, "state"),
      assigneeId: stringFilter(query.filters, "assignee"),
      labelId: stringFilter(query.filters, "label"),
      since: query.since,
    });
    let records = issues.map(issueToRecord);
    if (query.text) records = textFilter(records, query.text);
    return applyLimit(records, query.limit);
  }

  async function fetchProjects(query: DataQuery): Promise<DataRecord[]> {
    const gw = await gateway();
    const projects = await gw.listProjects({ since: query.since });
    let records = projects.map(projectToRecord);
    if (query.text) records = textFilter(records, query.text);
    return applyLimit(records, query.limit);
  }

  async function fetchCycles(query: DataQuery): Promise<DataRecord[]> {
    const gw = await gateway();
    const cycles = await gw.listCycles({
      teamId: stringFilter(query.filters, "team"),
      since: query.since,
    });
    let records = cycles.map(cycleToRecord);
    if (query.text) records = textFilter(records, query.text);
    return applyLimit(records, query.limit);
  }

  async function fetchComments(query: DataQuery): Promise<DataRecord[]> {
    const gw = await gateway();
    const comments = await gw.listComments({ since: query.since });
    let records = comments.map(commentToRecord);
    if (query.text) records = textFilter(records, query.text);
    return applyLimit(records, query.limit);
  }

  return {
    id: "linear",
    kinds: [...KINDS],

    async fetch(query: DataQuery): Promise<DataRecord[]> {
      const kind = isKnownKind(query.kind) ? query.kind : "issue";
      switch (kind) {
        case "issue":
          return fetchIssues(query);
        case "project":
          return fetchProjects(query);
        case "cycle":
          return fetchCycles(query);
        case "comment":
          return fetchComments(query);
      }
    },

    async get(id: string): Promise<DataRecord | null> {
      const gw = await gateway();
      const issue = await gw.getIssue(id);
      if (issue) return issueToRecord(issue);
      const comment = await gw.getComment(id);
      if (comment) return commentToRecord(comment);
      const project = await gw.getProject(id);
      if (project) return projectToRecord(project);
      const cycle = await gw.getCycle(id);
      if (cycle) return cycleToRecord(cycle);
      return null;
    },
  };
}
