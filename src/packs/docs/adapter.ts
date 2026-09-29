import type { CredentialStore } from "@/contracts/credentials";
import type { DataAdapter, DataQuery, DataRecord } from "@/contracts/pack";
import { buildCorpus } from "./corpus";
import { Bm25Index } from "./bm25";
import { documentToRecord } from "./mapping";
import type { DocsSettings } from "./types";

export interface DocsAdapterDeps {
  credentialStore: CredentialStore;
}

function readDocsSettings(settings: Record<string, unknown>): DocsSettings | null {
  const root = settings.root;
  const allowlist = settings.allowlist;
  if (typeof root !== "string" || root.trim() === "") return null;
  if (!Array.isArray(allowlist) || !allowlist.every((e) => typeof e === "string")) return null;
  return { root, allowlist: allowlist as string[] };
}

function applyLimit(records: DataRecord[], limit: number | undefined): DataRecord[] {
  return typeof limit === "number" ? records.slice(0, limit) : records;
}

/**
 * Local markdown over an allowlisted folder set. Lexical retrieval only
 * (`bm25.ts`) — no vector DB.
 *
 * `fetch()` returning `[]` here has two entirely different meanings, and
 * only one of them is the "never paper over a failure" hard constraint:
 *   - unconfigured / empty allowlist → `[]` is the CORRECT, spec-mandated
 *     answer (the allowlist is a boundary, not a hint) — not a failure.
 *   - an actual read error on an already-validated folder is swallowed by
 *     `corpus.ts` at the single-file/subfolder level so one bad entry can't
 *     blank out the whole corpus; see that file's docstring.
 * Neither case throws, which is a deliberate divergence from the Linear
 * adapter (where an unconfigured connection DOES throw) — see
 * `Docs/packs.md` for why the two packs' failure semantics differ.
 */
export function createDocsAdapter(deps: DocsAdapterDeps): DataAdapter {
  async function settings(): Promise<DocsSettings | null> {
    const status = await deps.credentialStore.status("docs");
    return readDocsSettings(status.settings);
  }

  async function allRecords(): Promise<DataRecord[]> {
    const docs = await buildCorpus(await settings());
    return docs.map(documentToRecord);
  }

  return {
    id: "docs",
    kinds: ["document"],

    async fetch(query: DataQuery): Promise<DataRecord[]> {
      if (query.kind && query.kind !== "document") return [];

      const docs = await buildCorpus(await settings());
      let records = docs.map(documentToRecord);

      if (query.since) {
        const sinceMs = new Date(query.since).getTime();
        records = records.filter((r) => new Date(r.updatedAt).getTime() >= sinceMs);
      }

      if (query.text) {
        const index = new Bm25Index(
          docs.map((d) => ({ id: d.id, title: d.title, headings: d.headings, body: d.body })),
        );
        const hits = index.search(query.text, query.limit);
        const byId = new Map(records.map((r) => [r.id, r]));
        return hits.map((hit) => byId.get(hit.id)).filter((r): r is DataRecord => Boolean(r));
      }

      records = [...records].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
      return applyLimit(records, query.limit);
    },

    async get(id: string): Promise<DataRecord | null> {
      const records = await allRecords();
      return records.find((r) => r.id === id) ?? null;
    },
  };
}
