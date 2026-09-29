"use client";

import { useEffect, useId, useState } from "react";
import type { ConnectionStatus } from "@/contracts";
import { FolderPicker } from "@/ui/settings/FolderPicker";
import { noopRenderContext } from "@/ui/lib/renderContext";
import { fetchDocsFolders, putSettings } from "./api";
import { buildFolderTree } from "./folderTree";

/**
 * The docs connection has no secret and no default (ADR 0005): `root` and
 * `allowlist` are both required, and the real target is a personal vault.
 * The flow is deliberately two steps — browse a candidate root, THEN choose
 * folders, THEN save both together — because the root being browsed may not
 * be the root that's saved, and nothing is indexed until an explicit save.
 *
 * This composes C's `FolderPicker` (the actual folder tree/checkbox UI) with
 * a root text entry this package owns: a free-text root is unavoidable
 * (there is no OS file-browse affordance in a POC without a dependency), but
 * FOLDER SELECTION itself stays checkbox-only over whatever the server's
 * `listFolders` actually returned — nothing typed here can select a path
 * that call didn't offer.
 */
export function DocsConnectionSection({
  status,
  onSaved,
}: {
  status: ConnectionStatus;
  onSaved: (next: ConnectionStatus) => void;
}) {
  const savedRoot = typeof status.settings.root === "string" ? status.settings.root : "";
  const savedAllowlist = Array.isArray(status.settings.allowlist)
    ? status.settings.allowlist.filter((v): v is string => typeof v === "string")
    : [];

  const reactId = useId();
  const rootFieldId = `${reactId}-root`;

  const [candidateRoot, setCandidateRoot] = useState(savedRoot);
  const [loadedRoot, setLoadedRoot] = useState<string | null>(null);
  const [folders, setFolders] = useState<string[]>([]);
  const [selectedPaths, setSelectedPaths] = useState<string[]>(savedAllowlist);
  const [expandedPaths, setExpandedPaths] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = async (root: string) => {
    if (!root.trim()) return;
    setLoading(true);
    setLoadError(null);
    setSaved(false);
    try {
      const list = await fetchDocsFolders(root);
      setFolders(list);
      setLoadedRoot(root);
      // Keep only selections that still exist under the freshly loaded tree.
      setSelectedPaths((prev) => prev.filter((p) => list.includes(p)));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
      setFolders([]);
      setLoadedRoot(null);
    } finally {
      setLoading(false);
    }
  };

  // A returning user who already configured docs should see their existing
  // selection, not an empty tree — auto-load once, using the root this
  // connection had when the page first mounted.
  useEffect(() => {
    if (savedRoot) load(savedRoot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    if (!loadedRoot || selectedPaths.length === 0) return;
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      const next = await putSettings("docs", { root: loadedRoot, allowlist: selectedPaths });
      onSaved(next);
      setSaved(true);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const tree = buildFolderTree(folders);
  const ctx = noopRenderContext({
    emit: (action, payload) => {
      if (action === "toggleFolder") {
        setSelectedPaths((payload as { selectedPaths: string[] }).selectedPaths);
        setSaved(false);
      } else if (action === "toggleExpand") {
        setExpandedPaths((payload as { expandedPaths: string[] }).expandedPaths);
      }
    },
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor={rootFieldId} className="text-sm font-medium">
          Docs root
        </label>
        <p className="text-xs text-content-secondary">
          No default — type the absolute path to a folder and load it to choose what's indexed.
          The real target is a personal vault; nothing is browsed or indexed until you ask.
        </p>
        <div className="flex items-center gap-2">
          <input
            id={rootFieldId}
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="/absolute/path/to/a/folder"
            value={candidateRoot}
            onChange={(e) => setCandidateRoot(e.target.value)}
            className="min-w-0 flex-1 rounded-card-sm border border-border p-1.5 font-mono text-sm"
          />
          <button
            type="button"
            className="dino-press rounded-pill border border-border px-3 py-1 text-sm font-medium hover:bg-surface-secondary disabled:opacity-40"
            disabled={loading || candidateRoot.trim().length === 0}
            onClick={() => load(candidateRoot)}
          >
            {loading ? "Loading…" : "Load folders"}
          </button>
        </div>
        {loadError && (
          <p role="alert" className="text-xs text-viz-status-critical">
            {loadError}
          </p>
        )}
      </div>

      {loadedRoot && (
        <>
          <FolderPicker id="docs-folders" root={loadedRoot} tree={tree} selectedPaths={selectedPaths} expandedPaths={expandedPaths} ctx={ctx} />
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="dino-press rounded-pill bg-content-primary px-3 py-1 text-sm font-medium text-background disabled:opacity-40"
              disabled={saving || selectedPaths.length === 0}
              onClick={save}
            >
              {saving ? "Saving…" : "Save folder selection"}
            </button>
            {saved && (
              <span role="status" className="text-xs text-viz-status-good">
                Saved.
              </span>
            )}
          </div>
          {saveError && (
            <p role="alert" className="text-xs text-viz-status-critical">
              {saveError}
            </p>
          )}
        </>
      )}
    </div>
  );
}
