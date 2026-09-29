/**
 * dino Tier 1 component catalog and design tokens (agent C).
 *
 * Consumers should generally take `catalog` (a `ComponentCatalog`) rather than
 * importing individual components — the surface engine (A) receives it by
 * injection and must not import from `src/ui` directly, per
 * `src/contracts/component.ts`'s `PatchValidator` doc comment. Direct
 * component imports below exist for the /spec page and for tests.
 */
export { catalog, CATALOG_SPECS } from "./catalog";

export * from "./primitives/Prose";
export * from "./primitives/RecordList";
export * from "./primitives/DeltaList";
export * from "./primitives/Timeline";
export * from "./primitives/EvidencePanel";
export * from "./primitives/AttributeMatrix";
export * from "./primitives/CohortSplit";
export * from "./primitives/MetricTile";
export * from "./primitives/SourceTrace";
export * from "./primitives/DraftEditor";
export * from "./primitives/ProposalCard";
export * from "./primitives/shared/StatusBadge";

export * from "./settings/SecretField";
export * from "./settings/ConnectionRow";
export * from "./settings/FolderPicker";
export * from "./settings/ModelPicker";

export * from "./dataviz/palette";

export { cx } from "./lib/cx";
export { noopRenderContext } from "./lib/renderContext";
export { formatRelativeTime, formatNumber, formatDelta } from "./lib/format";
