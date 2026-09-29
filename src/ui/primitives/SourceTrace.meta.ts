import { z } from "zod";
import { sourceRefSchema, type SourceRef } from "@/contracts/surface";
import type { ComponentMeta } from "../componentMeta";

const traceStepSchema = z.object({
  id: z.string(),
  /** What happened at this step, e.g. "Summed 14 issue estimates". */
  label: z.string(),
  source: sourceRefSchema,
});
export type SourceTraceStep = z.infer<typeof traceStepSchema>;

export const sourceTraceProps = z.object({
  id: z.string(),
  /** The rendered value this trace explains, e.g. "Cycle health: 82%". A value
   *  with no SourceRef chain is a bug, per ADR — this component IS that check,
   *  made visible. */
  valueLabel: z.string(),
  chain: z.array(traceStepSchema).min(1),
  expanded: z.boolean().optional(),
});
export type SourceTraceProps = z.infer<typeof sourceTraceProps>;

export const sourceTraceMeta: ComponentMeta = {
  type: "SourceTrace",
  tier: 1,
  description:
    "The provenance chain for a SINGLE rendered value — every transform from raw " +
    "source to the number on screen, disclosed on demand. Use for INVESTIGATE " +
    "('where did this number come from') and SYNTHESIZE, wherever a claim needs to be " +
    "checkable. Choose over EvidencePanel when there is one value's derivation to " +
    "audit rather than several excerpts to weigh against each other.",
  modes: ["INVESTIGATE", "SYNTHESIZE"],
  propsSchema: sourceTraceProps,
  manipulations: [
    {
      action: "expand",
      payloadSchema: z.object({ componentId: z.string(), expanded: z.boolean() }),
      describe: (payload) => ((payload as { expanded: boolean }).expanded ? "Show the source chain" : "Hide the source chain"),
      fastPath: (payload) => {
        const { componentId, expanded } = payload as { componentId: string; expanded: boolean };
        return [{ op: "updateProps", id: componentId, props: { expanded } }];
      },
    },
    {
      action: "viewSource",
      payloadSchema: z.object({ sourceRef: sourceRefSchema }),
      describe: (payload) => `Show the source for “${(payload as { sourceRef: SourceRef }).sourceRef.label}”`,
      fastPath: (payload) => {
        const { sourceRef } = payload as { sourceRef: SourceRef };
        return [{ op: "updateData", path: "/ui/activeSourceId", value: sourceRef.recordId }];
      },
    },
  ],
};
