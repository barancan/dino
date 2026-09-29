import { z } from "zod";
import type { ComponentMeta } from "../componentMeta";

export interface FolderNode {
  path: string;
  name: string;
  children?: FolderNode[];
}
const folderNodeSchema: z.ZodType<FolderNode> = z.lazy(() =>
  z.object({
    path: z.string(),
    name: z.string(),
    children: z.array(folderNodeSchema).optional(),
  }),
);

export const folderPickerProps = z.object({
  id: z.string(),
  /** Display root — everything below is offered by the server's `listFolders`;
   *  there is deliberately no free-text path input, so nothing outside this
   *  tree is even offerable, let alone selectable. */
  root: z.string(),
  tree: z.array(folderNodeSchema),
  selectedPaths: z.array(z.string()),
  expandedPaths: z.array(z.string()).optional(),
});
export type FolderPickerProps = z.infer<typeof folderPickerProps>;

export const folderPickerMeta: ComponentMeta = {
  type: "FolderPicker",
  tier: 1,
  description:
    "A checkbox tree over the docs connection's `listFolders(root)` result, with no " +
    "free-text path entry — nothing outside the offered tree can be selected. Selecting " +
    "a folder includes its descendants. Always states plainly what will and will not be " +
    "indexed; nothing is indexed until a folder is explicitly checked. Settings-page " +
    "only, one per docs connection.",
  modes: ["LOCATE", "MONITOR", "INVESTIGATE", "COMPARE", "SYNTHESIZE", "DRAFT"],
  propsSchema: folderPickerProps,
  manipulations: [
    {
      action: "toggleFolder",
      payloadSchema: z.object({ componentId: z.string(), selectedPaths: z.array(z.string()) }),
      describe: (payload) => {
        const { selectedPaths } = payload as { selectedPaths: string[] };
        return `Index ${selectedPaths.length} folder(s)`;
      },
      fastPath: (payload) => {
        const { componentId, selectedPaths } = payload as { componentId: string; selectedPaths: string[] };
        return [{ op: "updateProps", id: componentId, props: { selectedPaths } }];
      },
    },
    {
      action: "toggleExpand",
      payloadSchema: z.object({ componentId: z.string(), expandedPaths: z.array(z.string()) }),
      describe: () => "Expand or collapse a folder",
      fastPath: (payload) => {
        const { componentId, expandedPaths } = payload as { componentId: string; expandedPaths: string[] };
        return [{ op: "updateProps", id: componentId, props: { expandedPaths } }];
      },
    },
  ],
};
