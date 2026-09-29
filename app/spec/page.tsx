"use client";

/**
 * /spec — renders every Tier 1 primitive, at every variant, in both themes,
 * side by side on one screen, against fixed fixtures (a fixed `now` so
 * relative-time text is reproducible). A token change should be visually
 * diffable in one view: the light and dark columns sit next to each other,
 * each independently theme-scoped via `[data-theme]` (see globals.css) rather
 * than relying on the OS preference, so both always render regardless of the
 * environment this runs in.
 */

import type { ReactNode } from "react";
import { noopRenderContext } from "@/ui/lib/renderContext";
import { Prose } from "@/ui/primitives/Prose";
import { RecordList } from "@/ui/primitives/RecordList";
import { DeltaList } from "@/ui/primitives/DeltaList";
import { Timeline } from "@/ui/primitives/Timeline";
import { EvidencePanel } from "@/ui/primitives/EvidencePanel";
import { AttributeMatrix } from "@/ui/primitives/AttributeMatrix";
import { CohortSplit } from "@/ui/primitives/CohortSplit";
import { MetricTile } from "@/ui/primitives/MetricTile";
import { SourceTrace } from "@/ui/primitives/SourceTrace";
import { DraftEditor } from "@/ui/primitives/DraftEditor";
import { ProposalCard } from "@/ui/primitives/ProposalCard";
import { SecretField } from "@/ui/settings/SecretField";
import { ConnectionRow } from "@/ui/settings/ConnectionRow";
import { FolderPicker, type FolderNode } from "@/ui/settings/FolderPicker";
import { ModelPicker } from "@/ui/settings/ModelPicker";
import { CATALOG_SPECS } from "@/ui/catalog";

const NOW = "2026-09-29T16:00:00Z";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-border pb-8">
      <h2 className="text-lg font-semibold tracking-[-0.025em]">{title}</h2>
      {children}
    </section>
  );
}

function Variant({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-card border border-border-subtle p-3">
      <p className="text-xs font-semibold uppercase tracking-[-0.32px] text-content-tertiary">{label}</p>
      {children}
    </div>
  );
}

const folderTree: FolderNode[] = [
  { path: "/docs/product", name: "product", children: [{ path: "/docs/product/specs", name: "specs" }, { path: "/docs/product/notes", name: "notes" }] },
  { path: "/docs/eng", name: "eng" },
  { path: "/docs/personal", name: "personal (do not index)" },
];

/**
 * All fixtures live in one place so the same data renders in both themes.
 * `prefix` namespaces every component `id` (and DOM ids derived from it) so
 * the light and dark columns — the same fixtures, rendered twice on one page
 * — never collide on `id`/`aria-*`/`for` attributes.
 */
function Catalog({ prefix }: { prefix: string }) {
  const ctx = noopRenderContext();
  const id = (suffix: string) => `${prefix}-${suffix}`;
  const recordSelection = ["1"];
  const matrixSelection: string[] = [];
  const evidenceSelection = ["x1"];
  const cohortSide: "left" | "right" | null = "left";
  const draft = "Shipping the export bundle Friday.";
  const secretConfigured = true;
  const folderSelection = ["/docs/eng"];
  const folderExpanded = ["/docs/product"];
  const model = "claude-opus-5";

  return (
    <div className="flex flex-col gap-10">
      <Section title="Prose">
        <Variant label="Grounded answer with a citation">
          <Prose
            ctx={ctx}
            blocks={[
              { kind: "heading", level: 2, text: "Cycle 14 status" },
              {
                kind: "paragraph",
                inline: [
                  { text: "3 issues are blocking the release, " },
                  { text: "up from 1 last week", strong: true, source: { packId: "linear", recordId: "iss-1", label: "DINO-142" } },
                  { text: "." },
                ],
              },
              { kind: "list", items: [[{ text: "DINO-142 — export bundling" }], [{ text: "DINO-150 — folder picker" }]] },
              { kind: "quote", inline: [{ text: "Reviewer requested changes on the export path." }] },
            ]}
          />
        </Variant>
      </Section>

      <Section title="RecordList">
        <Variant label="Selectable, grouped, with a changed row and a removed row">
          <RecordList
            ctx={ctx}
            id={id("rl-1")}
            caption="Issues assigned to you"
            selectable="multi"
            selectedIds={recordSelection}
            sortBy="primary"
            sortDirection="asc"
            sortableColumns={["primary"]}
            columns={[{ key: "assignee", label: "Assignee" }]}
            records={[
              { id: "1", primary: "DINO-142", secondary: "Fix export bundling", group: "In review", cells: { assignee: "Priya" }, badges: [{ label: "In review", status: "warning" }] },
              { id: "2", primary: "DINO-150", secondary: "Add folder picker", group: "In review", changed: true, cells: { assignee: "Priya" } },
              { id: "3", primary: "DINO-101", secondary: "Old export spike", group: "Backlog", deleted: true, cells: { assignee: "—" } },
            ]}
          />
        </Variant>
        <Variant label="Empty state">
          <RecordList ctx={ctx} id={id("rl-2")} caption="Issues" records={[]} emptyState={{ title: "All clear", description: "Nothing needs you right now." }} />
        </Variant>
      </Section>

      <Section title="DeltaList">
        <Variant label="Rising, falling and flat deltas">
          <DeltaList
            ctx={ctx}
            id={id("dl-1")}
            caption="Since yesterday"
            now={NOW}
            items={[
              { id: "a", label: "Open bugs", delta: 3, detail: "3 new bugs filed since Monday.", since: "2026-09-28T10:00:00Z", status: "warning" },
              { id: "b", label: "Cycle velocity", delta: -2, since: "2026-09-27T10:00:00Z" },
              { id: "c", label: "Docs indexed", delta: 0, since: "2026-09-29T09:00:00Z" },
            ]}
          />
        </Variant>
      </Section>

      <Section title="Timeline">
        <Variant label="Selected event with expandable detail">
          <Timeline
            ctx={ctx}
            id={id("tl-1")}
            caption="DINO-142 history"
            subject="DINO-142"
            now={NOW}
            selectedEventId="e2"
            expandedIds={["e2"]}
            events={[
              { id: "e1", at: "2026-09-27T10:00:00Z", title: "Opened", actor: "Priya" },
              { id: "e2", at: "2026-09-28T10:00:00Z", title: "Moved to In Review", detail: "Reviewer requested changes to the export path.", status: "warning" },
              { id: "e3", at: "2026-09-29T09:00:00Z", title: "Comment added", actor: "Priya" },
            ]}
          />
        </Variant>
      </Section>

      <Section title="EvidencePanel">
        <Variant label="Two excerpts, one selected, with relevance">
          <EvidencePanel
            ctx={ctx}
            id={id("ev-1")}
            caption="Why did the Nordic pilot slip?"
            selectedIds={evidenceSelection}
            excerpts={[
              { id: "x1", snippet: "The Nordic pilot slipped due to a staffing gap in week 3.", source: { packId: "docs", recordId: "note-1", label: "Weekly notes" }, relevance: 0.86 },
              { id: "x2", snippet: "DINO-142 blocked on export bundling, unresolved for 6 days.", source: { packId: "linear", recordId: "iss-142", label: "DINO-142" }, relevance: 0.42 },
            ]}
          />
        </Variant>
      </Section>

      <Section title="AttributeMatrix">
        <Variant label="Numeric heat column + status column, one row selected">
          <AttributeMatrix
            ctx={ctx}
            id={id("am-1")}
            caption="Team comparison"
            rowLabel="Team"
            selectedRowIds={matrixSelection}
            columns={[
              { key: "open", label: "Open issues", numeric: true },
              { key: "health", label: "Health" },
            ]}
            rows={[
              { id: "a", label: "Growth", values: { open: 12, health: "At risk" }, cellStatus: { health: "warning" } },
              { id: "b", label: "Platform", values: { open: 3, health: "Healthy" }, cellStatus: { health: "good" } },
              { id: "c", label: "Data", values: { open: 22, health: "Blocked" }, cellStatus: { health: "critical" } },
            ]}
          />
        </Variant>
      </Section>

      <Section title="CohortSplit">
        <Variant label="Before / after a boundary, one side focused">
          <CohortSplit
            ctx={ctx}
            id={id("cs-1")}
            caption="Retention by cohort"
            boundary="Signed up before vs after the pricing change"
            metricLabel="30-day retention"
            leftLabel="Before"
            rightLabel="After"
            leftValue={62}
            rightValue={48}
            leftCount={120}
            rightCount={95}
            selectedSide={cohortSide}
          />
        </Variant>
      </Section>

      <Section title="MetricTile">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <MetricTile ctx={ctx} id={id("mt-1")} label="Open bugs" value={12} delta={{ value: -4, sinceLabel: "vs last week" }} status="warning" sparkline={[18, 16, 15, 13, 12]} />
          <MetricTile ctx={ctx} id={id("mt-2")} label="Cycle health" value="82%" delta={{ value: 3 }} status="good" size="lg" selected />
          <MetricTile ctx={ctx} id={id("mt-3")} label="Docs indexed" value={0} size="sm" />
        </div>
      </Section>

      <Section title="SourceTrace">
        <Variant label="Expanded provenance chain">
          <SourceTrace
            ctx={ctx}
            id={id("st-1")}
            valueLabel="Cycle health: 82%"
            expanded
            chain={[
              { id: "s1", label: "Summed 14 issue estimates", source: { packId: "linear", recordId: "cyc-14", label: "Cycle 14" } },
              { id: "s2", label: "Weighted by priority", source: { packId: "linear", recordId: "cyc-14-weights", label: "Cycle 14 weighting" } },
            ]}
          />
        </Variant>
      </Section>

      <Section title="DraftEditor">
        <Variant label="With citations and help text">
          <DraftEditor
            ctx={ctx}
            id={id("de-1")}
            label="Draft a status update"
            value={draft}
            target="status-update"
            helpText="Visible to the whole team on the cycle page."
            maxLength={280}
            citations={[{ packId: "linear", recordId: "iss-142", label: "DINO-142" }]}
          />
        </Variant>
      </Section>

      <Section title="ProposalCard">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <ProposalCard ctx={ctx} id={id("pc-1")} actionId="assign-priya" summary="Assign DINO-142 to Priya and set priority High" proposedAt="2026-09-29T15:50:00Z" status="proposed" now={NOW} />
          <ProposalCard ctx={ctx} id={id("pc-2")} actionId="comment-1" summary="Post the drafted status update as a comment on DINO-142" proposedAt="2026-09-29T15:00:00Z" status="failed" errorMessage="Linear API returned 403 Forbidden" now={NOW} />
        </div>
      </Section>

      <Section title="Settings primitives">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Variant label="SecretField — configured">
            <SecretField ctx={ctx} id={id("sf-1")} label="Anthropic API key" configured={secretConfigured} maskedHint="••••4f2a" />
          </Variant>
          <Variant label="SecretField — not configured">
            <SecretField ctx={ctx} id={id("sf-2")} label="OpenAI API key" configured={false} />
          </Variant>
          <Variant label="ConnectionRow — healthy / unhealthy">
            <div className="flex flex-col">
              <ConnectionRow ctx={ctx} id={id("cr-1")} name="Anthropic" configured health="healthy" lastCheckedAt="2026-09-29T15:55:00Z" now={NOW} />
              <ConnectionRow ctx={ctx} id={id("cr-2")} name="Linear" configured health="unhealthy" lastError="401 Unauthorized — token expired" lastCheckedAt="2026-09-29T15:40:00Z" now={NOW} />
            </div>
          </Variant>
          <Variant label="ModelPicker">
            <ModelPicker
              ctx={ctx}
              id={id("mp-1")}
              label="Model for the surface composer"
              selectedId={model}
              options={[
                { id: "claude-opus-5", label: "Claude Opus 5", contextWindow: 200_000, relativeCost: "high", isDefault: true },
                { id: "claude-sonnet-5", label: "Claude Sonnet 5", contextWindow: 200_000, relativeCost: "medium" },
                { id: "claude-haiku-4-5", label: "Claude Haiku 4.5", contextWindow: 200_000, relativeCost: "low" },
              ]}
            />
          </Variant>
          <Variant label="FolderPicker">
            <FolderPicker ctx={ctx} id={id("fp-1")} root="/docs" tree={folderTree} selectedPaths={folderSelection} expandedPaths={folderExpanded} />
          </Variant>
        </div>
      </Section>
    </div>
  );
}

export default function SpecPage() {
  return (
    <main className="min-h-screen">
      <header className="border-b border-border p-6">
        <h1 className="text-2xl font-semibold tracking-[-0.05em]">dino component spec</h1>
        <p className="mt-1 max-w-[64ch] text-sm text-content-secondary">
          Every Tier 1 primitive, every documented variant, both themes side by side. {CATALOG_SPECS.length} components in
          the catalog.
        </p>
      </header>
      <div className="grid grid-cols-1 lg:grid-cols-2">
        <div data-theme="light" className="p-6">
          <p className="mb-6 text-xs font-semibold uppercase tracking-[-0.32px] text-content-tertiary">Light</p>
          <Catalog prefix="light" />
        </div>
        <div data-theme="dark" className="border-t border-border p-6 lg:border-l lg:border-t-0">
          <p className="mb-6 text-xs font-semibold uppercase tracking-[-0.32px] text-content-tertiary">Dark</p>
          <Catalog prefix="dark" />
        </div>
      </div>
    </main>
  );
}
