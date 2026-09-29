"use client";

import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { folderPickerMeta, folderPickerProps, type FolderNode, type FolderPickerProps } from "./FolderPicker.meta";

export { folderPickerProps, folderPickerMeta, type FolderNode, type FolderPickerProps } from "./FolderPicker.meta";

export interface FolderPickerComponentProps extends FolderPickerProps {
  ctx?: RenderContext;
}

function collectPaths(node: FolderNode): string[] {
  return [node.path, ...(node.children ?? []).flatMap(collectPaths)];
}

function FolderRow({
  scopeId,
  node,
  depth,
  selectedSet,
  expandedSet,
  onToggleSelect,
  onToggleExpand,
}: {
  scopeId: string;
  node: FolderNode;
  depth: number;
  selectedSet: Set<string>;
  expandedSet: Set<string>;
  onToggleSelect: (node: FolderNode) => void;
  onToggleExpand: (path: string) => void;
}) {
  const hasChildren = (node.children?.length ?? 0) > 0;
  const expanded = expandedSet.has(node.path);
  const selected = selectedSet.has(node.path);
  // Namespaced by the picker's own id — two FolderPicker instances showing
  // the same tree (e.g. this catalog's light/dark spec columns) must not
  // collide on DOM id, or every `htmlFor`/aria reference becomes ambiguous.
  const checkboxId = `${scopeId}-folder-${node.path}`;

  return (
    <li>
      <div className="flex items-center gap-1 py-1" style={{ paddingLeft: depth * 16 }}>
        {hasChildren ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={expanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
            className="h-5 w-5 shrink-0 text-content-tertiary"
            onClick={() => onToggleExpand(node.path)}
          >
            {expanded ? "▾" : "▸"}
          </button>
        ) : (
          <span className="h-5 w-5 shrink-0" aria-hidden="true" />
        )}
        <input id={checkboxId} type="checkbox" checked={selected} onChange={() => onToggleSelect(node)} />
        <label htmlFor={checkboxId} className="text-sm">
          {node.name}
        </label>
      </div>
      {hasChildren && expanded && (
        <ul>
          {node.children!.map((child) => (
            <FolderRow
              key={child.path}
              scopeId={scopeId}
              node={child}
              depth={depth + 1}
              selectedSet={selectedSet}
              expandedSet={expandedSet}
              onToggleSelect={onToggleSelect}
              onToggleExpand={onToggleExpand}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function FolderPicker({
  id,
  root,
  tree,
  selectedPaths,
  expandedPaths = [],
  ctx = noopRenderContext(),
}: FolderPickerComponentProps) {
  const selectedSet = new Set(selectedPaths);
  const expandedSet = new Set(expandedPaths);

  const toggleSelect = (node: FolderNode) => {
    const descendants = collectPaths(node);
    const willSelect = !selectedSet.has(node.path);
    const next = willSelect
      ? [...new Set([...selectedPaths, ...descendants])]
      : selectedPaths.filter((p) => !descendants.includes(p));
    ctx.reportInteraction("selecting");
    ctx.emit("toggleFolder", { componentId: id, selectedPaths: next });
  };

  const toggleExpand = (path: string) => {
    const next = expandedSet.has(path) ? expandedPaths.filter((p) => p !== path) : [...expandedPaths, path];
    ctx.emit("toggleExpand", { componentId: id, expandedPaths: next });
  };

  return (
    <div>
      <p className="text-xs text-content-secondary">
        Nothing under <span className="font-mono">{root}</span> is indexed until you select a folder below. Checking a
        folder includes everything inside it; unchecking removes it from what gets indexed.
      </p>
      <ul aria-label={`Folders under ${root}`} className="mt-2">
        {tree.map((node) => (
          <FolderRow
            key={node.path}
            scopeId={id}
            node={node}
            depth={0}
            selectedSet={selectedSet}
            expandedSet={expandedSet}
            onToggleSelect={toggleSelect}
            onToggleExpand={toggleExpand}
          />
        ))}
      </ul>
      <p className={cx("mt-2 text-xs", selectedPaths.length === 0 ? "text-viz-status-warning" : "text-content-tertiary")}>
        {selectedPaths.length === 0
          ? "No folders selected — nothing will be indexed."
          : `${selectedPaths.length} folder(s) will be indexed.`}
      </p>
    </div>
  );
}

export const folderPickerSpec: ComponentSpec = {
  ...folderPickerMeta,
  render: (props, ctx) => <FolderPicker {...folderPickerProps.parse(props)} ctx={ctx} />,
};
