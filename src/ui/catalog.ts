import type { ComponentCatalog, ComponentSpec } from "@/contracts/component";
import type { Mode } from "@/contracts/surface";

import { proseSpec } from "./primitives/Prose";
import { recordListSpec } from "./primitives/RecordList";
import { deltaListSpec } from "./primitives/DeltaList";
import { timelineSpec } from "./primitives/Timeline";
import { evidencePanelSpec } from "./primitives/EvidencePanel";
import { attributeMatrixSpec } from "./primitives/AttributeMatrix";
import { cohortSplitSpec } from "./primitives/CohortSplit";
import { metricTileSpec } from "./primitives/MetricTile";
import { sourceTraceSpec } from "./primitives/SourceTrace";
import { draftEditorSpec } from "./primitives/DraftEditor";
import { proposalCardSpec } from "./primitives/ProposalCard";
import { secretFieldSpec } from "./settings/SecretField";
import { connectionRowSpec } from "./settings/ConnectionRow";
import { folderPickerSpec } from "./settings/FolderPicker";
import { modelPickerSpec } from "./settings/ModelPicker";

/** The full Tier 1 catalog, in the order the spec page renders them. */
export const CATALOG_SPECS: ComponentSpec[] = [
  proseSpec,
  recordListSpec,
  deltaListSpec,
  timelineSpec,
  evidencePanelSpec,
  attributeMatrixSpec,
  cohortSplitSpec,
  metricTileSpec,
  sourceTraceSpec,
  draftEditorSpec,
  proposalCardSpec,
  secretFieldSpec,
  connectionRowSpec,
  folderPickerSpec,
  modelPickerSpec,
];

class DinoComponentCatalog implements ComponentCatalog {
  private readonly byType = new Map<string, ComponentSpec>();

  constructor(specs: ComponentSpec[]) {
    for (const spec of specs) {
      if (this.byType.has(spec.type)) {
        throw new Error(`Duplicate ComponentSpec.type in catalog: "${spec.type}"`);
      }
      this.byType.set(spec.type, spec);
    }
  }

  list(): ComponentSpec[] {
    return [...this.byType.values()];
  }

  get(type: string): ComponentSpec | undefined {
    return this.byType.get(type);
  }

  forMode(mode: Mode): ComponentSpec[] {
    return this.list().filter((spec) => spec.modes.includes(mode));
  }
}

/** The catalog agent A/D/F consume — inject this, never import from `src/ui`
 *  directly (per `component.ts`'s `PatchValidator` doc comment). */
export const catalog: ComponentCatalog = new DinoComponentCatalog(CATALOG_SPECS);
