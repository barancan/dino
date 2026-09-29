import type { DataRecord } from "@/contracts/pack";
import type { ParsedDocument } from "./types";

const PACK_ID = "docs";

export function documentToRecord(doc: ParsedDocument): DataRecord {
  const excerpt = doc.body.trim().slice(0, 240);
  return {
    id: doc.id,
    packId: PACK_ID,
    kind: "document",
    title: doc.title,
    updatedAt: doc.updatedAt,
    fields: {
      path: doc.id,
      headings: doc.headings,
      wikilinks: doc.wikilinks,
      frontmatter: doc.frontmatter,
      excerpt,
      body: doc.body,
    },
    source: {
      packId: PACK_ID,
      recordId: doc.id,
      label: doc.title,
      // A resolvable local path, not a clickable URL — the export surface
      // renders vault paths as labelled references rather than links that
      // pretend to work (Docs/01-architecture.md, "Export").
      href: doc.absolutePath,
    },
  };
}
