import type { Mode } from "@/contracts/surface";
import type { ComponentMeta } from "./componentMeta";

import { proseMeta } from "./primitives/Prose.meta";
import { recordListMeta } from "./primitives/RecordList.meta";
import { deltaListMeta } from "./primitives/DeltaList.meta";
import { timelineMeta } from "./primitives/Timeline.meta";
import { evidencePanelMeta } from "./primitives/EvidencePanel.meta";
import { attributeMatrixMeta } from "./primitives/AttributeMatrix.meta";
import { cohortSplitMeta } from "./primitives/CohortSplit.meta";
import { metricTileMeta } from "./primitives/MetricTile.meta";
import { sourceTraceMeta } from "./primitives/SourceTrace.meta";
import { draftEditorMeta } from "./primitives/DraftEditor.meta";
import { proposalCardMeta } from "./primitives/ProposalCard.meta";
import { secretFieldMeta } from "./settings/SecretField.meta";
import { connectionRowMeta } from "./settings/ConnectionRow.meta";
import { folderPickerMeta } from "./settings/FolderPicker.meta";
import { modelPickerMeta } from "./settings/ModelPicker.meta";

/**
 * The server-safe twin of `src/ui/catalog.ts`. Same fifteen entries, same
 * order, but built entirely from `.meta.ts` files — none of which carry a
 * `"use client"` directive anywhere in their import graph, so this module is
 * safe to import from a Next.js Route Handler (`app/api/compose/route.ts`
 * does exactly that). `catalog.ts` imports the SAME fifteen `xMeta` objects
 * (via each primitive's `.tsx` file, spread into `xSpec` alongside
 * `render`), so there is exactly one place each component's `type`,
 * `description`, `modes`, `propsSchema` and `manipulations` are written down
 * — this file and `catalog.ts` both derive from it, neither duplicates it.
 *
 * This replaces `src/composer/monitorCatalogMeta.ts`, which existed only
 * because that single-source split hadn't been done yet — six hand-mirrored
 * specs, drift-checked by a test against the real catalog. That mirror is
 * deleted; there is nothing left to drift, because there is only one
 * source. See Docs/composer-shell.md for the full account of why the mirror
 * was needed in the first place and what changed.
 */
export const CATALOG_META: readonly ComponentMeta[] = [
  proseMeta,
  recordListMeta,
  deltaListMeta,
  timelineMeta,
  evidencePanelMeta,
  attributeMatrixMeta,
  cohortSplitMeta,
  metricTileMeta,
  sourceTraceMeta,
  draftEditorMeta,
  proposalCardMeta,
  secretFieldMeta,
  connectionRowMeta,
  folderPickerMeta,
  modelPickerMeta,
];

class ComponentMetaCatalog {
  private readonly byType = new Map<string, ComponentMeta>();

  constructor(specs: readonly ComponentMeta[]) {
    for (const spec of specs) {
      if (this.byType.has(spec.type)) {
        throw new Error(`Duplicate ComponentMeta.type in catalogMeta: "${spec.type}"`);
      }
      this.byType.set(spec.type, spec);
    }
  }

  list(): ComponentMeta[] {
    return [...this.byType.values()];
  }

  get(type: string): ComponentMeta | undefined {
    return this.byType.get(type);
  }

  forMode(mode: Mode): ComponentMeta[] {
    return this.list().filter((spec) => spec.modes.includes(mode));
  }
}

/** What `app/api/compose/route.ts` (or any future Route Handler that needs
 *  component metadata) injects instead of `@/ui`'s real `catalog`. */
export const catalogMeta = new ComponentMetaCatalog(CATALOG_META);
