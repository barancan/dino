import { z } from "zod";
import { sourceRefSchema } from "@/contracts/surface";
import type { ComponentCatalog, ComponentSpec } from "@/contracts/component";
import type { Mode } from "@/contracts/surface";

/**
 * A SERVER-SAFE mirror of the MONITOR-mode `ComponentSpec`s a composer
 * should actually be able to place (`src/ui/catalog.ts`'s Prose, RecordList,
 * DeltaList, Timeline, MetricTile, ProposalCard), for exactly one reason:
 * **every Tier 1 primitive file is
 * `"use client"`, and `@/ui/catalog.ts` cannot be loaded — statically OR via
 * a runtime `await import()` — from inside a Next.js Route Handler under
 * this project's Turbopack version.**
 *
 * Verified directly, not assumed: an isolated route handler doing nothing
 * but `const { proseSpec } = await import("@/ui/primitives/Prose")` gets
 * `proseSpec === undefined` back at request time (confirmed via a temporary
 * probe route, both in `next build`'s page-data collection AND in `next
 * dev`'s actual runtime) — the client component export survives, but a
 * plain co-located data export does not. `catalog.ts` aggregates fifteen
 * such specs into one `Map` keyed by `.type`; with several resolving to
 * `undefined`, the constructor's own duplicate-key guard fires with
 * `"Duplicate ComponentSpec.type in catalog: undefined"` before the route
 * handler runs at all. `src/ui/**` is not this package's owned path, and the
 * structural fix (splitting each primitive's schema/description from its
 * `"use client"` render function into a separate server-safe module) is a C
 * change, not an F one — flagged in Docs/composer-shell.md, not worked
 * around by reaching into that path.
 *
 * This is the honest, buildable-today alternative: everything the composer
 * ROUTE actually needs from a `ComponentSpec` server-side — `type`,
 * `description`, `modes`, `propsSchema` — copied by hand from the same
 * files, `render` stubbed to `() => null` (never called server-side; prop
 * validation and prompt-building never render anything). This is exactly
 * the "two hand-written mirrors that can drift" shape Wave 0's own
 * convention warns against — the difference is `monitorCatalogMeta.test.ts`
 * cross-checks every field against the REAL specs (importable fine under
 * Vitest/Node, which has no Turbopack RSC boundary) on every test run, so a
 * drift is a test failure, not a silent divergence. The CLIENT never uses
 * this file — `Shell.tsx`/`SurfaceRenderer.tsx` import the real `catalog`
 * from `@/ui` directly, where "use client" tainting is a non-issue.
 *
 * Deliberately EXCLUDES `SecretField`/`ConnectionRow`/`FolderPicker`/
 * `ModelPicker` even though `catalog.forMode("MONITOR")` technically
 * includes them — those four declare `modes: [ALL SIX]` in their real specs
 * (`src/ui/settings/*.tsx`), which is correct for "a settings form field has
 * no natural mode" but would otherwise let the composer's Tier 1 retrieval
 * genuinely select `SecretField` for a MONITOR surface. That is a real gap
 * between what `modes` technically allows and what the composer should ever
 * place — flagged in Docs/composer-shell.md, "The settings-primitive mode
 * gap", rather than worked around silently by mirroring it too.
 */

const statusSchema = z.enum(["good", "warning", "serious", "critical"]);

// ---------------------------------------------------------------------------
// Prose (src/ui/primitives/Prose.tsx)
// ---------------------------------------------------------------------------

const proseInlineSchema = z.object({
  text: z.string(),
  strong: z.boolean().optional(),
  source: sourceRefSchema.optional(),
});
const proseBlockSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("heading"), level: z.union([z.literal(1), z.literal(2), z.literal(3)]), text: z.string() }),
  z.object({ kind: z.literal("paragraph"), inline: z.array(proseInlineSchema).min(1) }),
  z.object({ kind: z.literal("list"), ordered: z.boolean().optional(), items: z.array(z.array(proseInlineSchema).min(1)) }),
  z.object({ kind: z.literal("quote"), inline: z.array(proseInlineSchema).min(1) }),
]);
const proseProps = z.object({
  blocks: z.array(proseBlockSchema).min(1),
  capWidth: z.enum(["rail", "none"]).optional(),
  tone: z.enum(["default", "muted"]).optional(),
  size: z.enum(["sm", "md", "lg"]).optional(),
  activeSourceId: z.string().optional(),
});

// ---------------------------------------------------------------------------
// RecordList
// ---------------------------------------------------------------------------

const recordListColumnSchema = z.object({ key: z.string(), label: z.string(), align: z.enum(["start", "end"]).optional() });
const recordListRecordSchema = z.object({
  id: z.string(),
  primary: z.string(),
  secondary: z.string().optional(),
  cells: z.record(z.string(), z.string()).optional(),
  badges: z.array(z.object({ label: z.string(), status: statusSchema.optional() })).optional(),
  group: z.string().optional(),
  changed: z.boolean().optional(),
  deleted: z.boolean().optional(),
});
const recordListProps = z.object({
  id: z.string(),
  caption: z.string(),
  records: z.array(recordListRecordSchema),
  columns: z.array(recordListColumnSchema).optional(),
  density: z.enum(["compact", "comfortable"]).optional(),
  selectable: z.enum(["none", "single", "multi"]).optional(),
  selectedIds: z.array(z.string()).optional(),
  sortBy: z.string().optional(),
  sortDirection: z.enum(["asc", "desc"]).optional(),
  sortableColumns: z.array(z.string()).optional(),
  emptyState: z.object({ title: z.string(), description: z.string().optional() }).optional(),
});

// ---------------------------------------------------------------------------
// DeltaList
// ---------------------------------------------------------------------------

const deltaItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  detail: z.string().optional(),
  delta: z.number(),
  deltaLabel: z.string().optional(),
  since: z.string(),
  status: statusSchema.optional(),
});
const deltaListProps = z.object({
  id: z.string(),
  caption: z.string(),
  items: z.array(deltaItemSchema),
  expandedIds: z.array(z.string()).optional(),
  emptyState: z.object({ title: z.string(), description: z.string().optional() }).optional(),
  now: z.string().optional(),
});

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

const timelineEventSchema = z.object({
  id: z.string(),
  at: z.string(),
  title: z.string(),
  detail: z.string().optional(),
  actor: z.string().optional(),
  status: statusSchema.optional(),
  sources: z.array(sourceRefSchema).optional(),
});
const timelineProps = z.object({
  id: z.string(),
  caption: z.string(),
  events: z.array(timelineEventSchema),
  subject: z.string().optional(),
  selectedEventId: z.string().optional(),
  expandedIds: z.array(z.string()).optional(),
  density: z.enum(["compact", "comfortable"]).optional(),
  emptyState: z.object({ title: z.string(), description: z.string().optional() }).optional(),
  now: z.string().optional(),
});

// ---------------------------------------------------------------------------
// MetricTile
// ---------------------------------------------------------------------------

const metricTileProps = z.object({
  id: z.string(),
  label: z.string(),
  value: z.union([z.number(), z.string()]),
  unit: z.string().optional(),
  delta: z.object({ value: z.number(), sinceLabel: z.string().optional() }).optional(),
  status: statusSchema.optional(),
  sparkline: z.array(z.number()).optional(),
  size: z.enum(["sm", "md", "lg"]).optional(),
  selected: z.boolean().optional(),
});

// ---------------------------------------------------------------------------
// ProposalCard
// ---------------------------------------------------------------------------

const proposalStatusSchema = z.enum(["proposed", "approved", "rejected", "executed", "failed"]);
const proposalCardProps = z.object({
  id: z.string(),
  actionId: z.string(),
  summary: z.string(),
  proposedAt: z.string(),
  status: proposalStatusSchema,
  detail: z.string().optional(),
  errorMessage: z.string().optional(),
  now: z.string().optional(),
});

// ---------------------------------------------------------------------------

function stub(type: string, tier: 1, description: string, modes: Mode[], propsSchema: z.ZodType): ComponentSpec {
  return { type, tier, description, modes, propsSchema, render: () => null };
}

export const MONITOR_CATALOG_META: readonly ComponentSpec[] = [
  stub(
    "Prose",
    1,
    "Rung-one prose answer: structured heading/paragraph/list/quote blocks with " +
      "inline strong emphasis and per-span source citations. Use for a direct text " +
      "answer to a question — no table, no chart, no record collection. Choose over " +
      "RecordList when the answer is a sentence or two, not a set of things; choose " +
      "over EvidencePanel when there is one coherent answer rather than multiple " +
      "excerpts to weigh side by side. Every mode can render Prose as its rung-one " +
      "fallback when confidence for a richer component is low.",
    ["LOCATE", "MONITOR", "INVESTIGATE", "COMPARE", "SYNTHESIZE", "DRAFT"],
    proseProps,
  ),
  stub(
    "RecordList",
    1,
    "A sortable, optionally selectable table or list of records (issues, documents, " +
      "people) with grouping, badges and per-row activation. Use for LOCATE ('find the " +
      "issues assigned to Priya') and MONITOR ('what's in review'). Choose over " +
      "AttributeMatrix when there is one dominant identity column rather than a grid of " +
      "attributes to compare; choose over DeltaList when rows are a stable collection " +
      "rather than a feed of recent changes. Rows never disappear when their underlying " +
      "record is deleted upstream — they flag as removed instead.",
    ["LOCATE", "MONITOR"],
    recordListProps,
  ),
  stub(
    "DeltaList",
    1,
    "A feed of recent changes, each with a signed delta (up/down, arrow + diverging " +
      "color + text — never color alone), a relative timestamp and an optional " +
      "disclosure detail. Use for MONITOR ('what moved since yesterday'). Choose over " +
      "RecordList when the point is the CHANGE itself (a delta, a direction, when it " +
      "happened) rather than the record's current attributes; choose over Timeline when " +
      "items are independent recent deltas rather than an ordered sequence of events on " +
      "one subject.",
    ["MONITOR"],
    deltaListProps,
  ),
  stub(
    "Timeline",
    1,
    "An ordered sequence of dated events about ONE subject (an issue's history, a " +
      "cycle's log), each selectable and optionally expandable to its evidence. Use for " +
      "MONITOR ('how did this get here') and INVESTIGATE ('walk me through what " +
      "happened'). Choose over DeltaList when events are ordered and about a single " +
      "subject rather than a flat feed of independent deltas across many subjects.",
    ["MONITOR", "INVESTIGATE"],
    timelineProps,
  ),
  stub(
    "MetricTile",
    1,
    "A single headline number with an optional signed delta, status and recent-trend " +
      "sparkline. This is the 'not a chart' answer — use it when the job is one " +
      "magnitude, not a distribution or a comparison. Use for MONITOR ('what's cycle " +
      "health right now') and INVESTIGATE drill-downs. Choose over DeltaList when there " +
      "is exactly one headline metric rather than a feed of several; choose over " +
      "CohortSplit when there is nothing to split against. The tile itself is the drill " +
      "affordance — clicking it focuses the metric for follow-up.",
    ["MONITOR", "INVESTIGATE"],
    metricTileProps,
  ),
  stub(
    "ProposalCard",
    1,
    "The approval gate: a plain-language summary of one proposed action with " +
      "Approve/Reject controls and a terminal status once decided. Renders in EVERY " +
      "mode wherever an action is proposed — this is the one consent primitive the " +
      "whole system routes through, so it never appears without an explicit human " +
      "decision required. A rejected proposal stays visible, recorded, not discarded.",
    ["LOCATE", "MONITOR", "INVESTIGATE", "COMPARE", "SYNTHESIZE", "DRAFT"],
    proposalCardProps,
  ),
];

class MonitorCatalogMeta implements ComponentCatalog {
  private readonly byType = new Map(MONITOR_CATALOG_META.map((s) => [s.type, s]));
  list(): ComponentSpec[] {
    return [...this.byType.values()];
  }
  get(type: string): ComponentSpec | undefined {
    return this.byType.get(type);
  }
  forMode(mode: Mode): ComponentSpec[] {
    return this.list().filter((s) => s.modes.includes(mode));
  }
}

/** What `app/api/compose/route.ts` injects into the composer and the
 *  validator instead of `@/ui`'s real `catalog` — see this file's own doc
 *  comment for why. */
export const monitorCatalogMeta: ComponentCatalog = new MonitorCatalogMeta();
