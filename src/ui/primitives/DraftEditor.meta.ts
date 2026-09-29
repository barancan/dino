import { z } from "zod";
import { sourceRefSchema, type SourceRef } from "@/contracts/surface";
import type { ComponentMeta } from "../componentMeta";

export const draftEditorProps = z.object({
  id: z.string(),
  /** Accessible label AND the model-facing description of what's being drafted. */
  label: z.string(),
  value: z.string(),
  placeholder: z.string().optional(),
  helpText: z.string().optional(),
  maxLength: z.number().int().positive().optional(),
  disabled: z.boolean().optional(),
  /** What kind of content this becomes — widens the surface without widening
   *  the editor's own affordances; a composer can target several channels
   *  with the same component. */
  target: z.enum(["comment", "status-update", "document"]).optional(),
  /** Excerpts pulled in from EvidencePanel/SourceTrace selections — shown as
   *  removable citation chips above the textarea. */
  citations: z.array(sourceRefSchema).optional(),
});
export type DraftEditorProps = z.infer<typeof draftEditorProps>;

export const draftEditorMeta: ComponentMeta = {
  type: "DraftEditor",
  tier: 1,
  description:
    "A labelled text composer for a comment, status update or document, carrying " +
    "removable citation chips pulled from evidence and a submit affordance that " +
    "PROPOSES the content (never posts it directly — approval happens elsewhere). Use " +
    "for DRAFT, the only mode where the surface's job is producing new written " +
    "content rather than displaying existing data.",
  modes: ["DRAFT"],
  propsSchema: draftEditorProps,
  manipulations: [
    {
      action: "edit",
      payloadSchema: z.object({ componentId: z.string(), value: z.string() }),
      describe: () => "Edit the draft text",
      fastPath: (payload) => {
        const { componentId, value } = payload as { componentId: string; value: string };
        return [{ op: "updateProps", id: componentId, props: { value } }];
      },
    },
    {
      action: "removeCitation",
      payloadSchema: z.object({ componentId: z.string(), citations: z.array(sourceRefSchema) }),
      describe: (payload) => `Remove a cited source, ${(payload as { citations: SourceRef[] }).citations.length} remaining`,
      fastPath: (payload) => {
        const { componentId, citations } = payload as { componentId: string; citations: SourceRef[] };
        return [{ op: "updateProps", id: componentId, props: { citations } }];
      },
    },
    {
      action: "submit",
      payloadSchema: z.object({
        componentId: z.string(),
        value: z.string(),
        target: z.enum(["comment", "status-update", "document"]),
        citations: z.array(sourceRefSchema),
      }),
      describe: (payload) => {
        const { target } = payload as { target: string };
        return `Propose this draft as a ${target}`;
      },
      // No fastPath: proposing content is exactly the "manipulation is
      // prompting" case that must reach the resolver/action gate, never
      // apply itself directly.
    },
  ],
};
