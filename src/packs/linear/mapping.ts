import type { DataRecord } from "@/contracts/pack";
import type { LinearComment, LinearCycle, LinearIssue, LinearProject } from "./schema";

const PACK_ID = "linear";

export function issueToRecord(issue: LinearIssue): DataRecord {
  return {
    id: issue.id,
    packId: PACK_ID,
    kind: "issue",
    title: `${issue.identifier} ${issue.title}`,
    updatedAt: issue.updatedAt,
    fields: {
      identifier: issue.identifier,
      description: issue.description ?? null,
      priority: issue.priority,
      priorityLabel: issue.priorityLabel,
      stateId: issue.state.id,
      stateName: issue.state.name,
      stateType: issue.state.type,
      assigneeId: issue.assignee?.id ?? null,
      assigneeName: issue.assignee?.name ?? null,
      creatorId: issue.creator?.id ?? null,
      creatorName: issue.creator?.name ?? null,
      teamId: issue.team.id,
      teamKey: issue.team.key,
      teamName: issue.team.name,
      projectId: issue.project?.id ?? null,
      projectName: issue.project?.name ?? null,
      cycleId: issue.cycle?.id ?? null,
      cycleNumber: issue.cycle?.number ?? null,
      labelIds: issue.labels.map((l) => l.id),
      labelNames: issue.labels.map((l) => l.name),
      dueDate: issue.dueDate,
      createdAt: issue.createdAt,
      startedAt: issue.startedAt,
      completedAt: issue.completedAt,
      canceledAt: issue.canceledAt,
      blockingIds: issue.relations.filter((r) => r.type === "blocks").map((r) => r.relatedIssueId),
      relatedIds: issue.relations.filter((r) => r.type === "related").map((r) => r.relatedIssueId),
      duplicateIds: issue.relations.filter((r) => r.type === "duplicate").map((r) => r.relatedIssueId),
      subscriberIds: issue.subscriberIds,
      stateHistory: issue.stateHistory,
    },
    source: {
      packId: PACK_ID,
      recordId: issue.id,
      label: issue.identifier,
      href: issue.url,
    },
  };
}

export function commentToRecord(comment: LinearComment): DataRecord {
  const snippet = comment.body.length > 80 ? `${comment.body.slice(0, 77)}...` : comment.body;
  return {
    id: comment.id,
    packId: PACK_ID,
    kind: "comment",
    title: snippet || "(empty comment)",
    updatedAt: comment.updatedAt,
    fields: {
      issueId: comment.issueId,
      body: comment.body,
      authorId: comment.author?.id ?? null,
      authorName: comment.author?.name ?? null,
      createdAt: comment.createdAt,
      mentionedUserIds: comment.mentionedUserIds,
    },
    source: {
      packId: PACK_ID,
      recordId: comment.id,
      label: `Comment on ${comment.issueId}`,
      href: comment.url,
    },
  };
}

export function projectToRecord(project: LinearProject): DataRecord {
  return {
    id: project.id,
    packId: PACK_ID,
    kind: "project",
    title: project.name,
    updatedAt: project.updatedAt,
    fields: {
      description: project.description ?? null,
      state: project.state,
      targetDate: project.targetDate,
      createdAt: project.createdAt,
      leadId: project.leadId,
    },
    source: {
      packId: PACK_ID,
      recordId: project.id,
      label: project.name,
      href: project.url,
    },
  };
}

export function cycleToRecord(cycle: LinearCycle): DataRecord {
  const title = cycle.name ? cycle.name : `Cycle ${cycle.number}`;
  return {
    id: cycle.id,
    packId: PACK_ID,
    kind: "cycle",
    title,
    updatedAt: cycle.updatedAt,
    fields: {
      number: cycle.number,
      teamId: cycle.teamId,
      startsAt: cycle.startsAt,
      endsAt: cycle.endsAt,
      createdAt: cycle.createdAt,
    },
    source: {
      packId: PACK_ID,
      recordId: cycle.id,
      label: title,
      ...(cycle.url ? { href: cycle.url } : {}),
    },
  };
}
