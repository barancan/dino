import type { CredentialStore } from "@/contracts/credentials";
import type { AttentionItem } from "@/contracts/pack";
import { createLinearGateway, type LinearGateway } from "./gateway";
import { issueToRecord } from "./mapping";
import { computeAttention, type ComputeAttentionOptions } from "./core/attention";

export interface LinearAttentionDeps {
  credentialStore: CredentialStore;
  gatewayFactory?: (apiKey: string) => LinearGateway;
}

export type LinearAttentionOptions = Partial<Omit<ComputeAttentionOptions, "now">> & { now?: string };

/**
 * The thin, impure wiring between the real (or fixture) gateway and the
 * deterministic `computeAttention` core: fetch issues + comments, map issues
 * to `DataRecord`s (attention items carry a `DataRecord`, not a raw
 * `LinearIssue`), resolve the viewer if the caller didn't pin one, and hand
 * everything to the pure core. Nothing here is a rule — every ranking
 * decision happens in `core/attention.ts`.
 */
export async function computeLinearAttention(
  deps: LinearAttentionDeps,
  opts: LinearAttentionOptions = {},
): Promise<AttentionItem[]> {
  const apiKey = await deps.credentialStore.readSecret("linear");
  if (!apiKey) {
    throw new Error(
      "linear attention: the linear connection is not configured (CredentialStore.readSecret returned null)",
    );
  }
  const gateway = (deps.gatewayFactory ?? createLinearGateway)(apiKey);

  const [issues, comments, viewer] = await Promise.all([
    gateway.listIssues({}),
    gateway.listComments({}),
    opts.viewerId ? null : gateway.viewer(),
  ]);

  const viewerId = opts.viewerId ?? viewer?.id;
  if (!viewerId) {
    throw new Error("linear attention: could not resolve a viewer id");
  }

  const issueRecords = new Map(issues.map((issue) => [issue.id, issueToRecord(issue)]));

  return computeAttention(issues, comments, issueRecords, {
    viewerId,
    now: opts.now ?? new Date().toISOString(),
    thresholds: opts.thresholds,
    weights: opts.weights,
  });
}
