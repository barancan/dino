/**
 * A tiny, SELF-CONTAINED `Dino` config used only by this package's own offline test
 * suite — deliberately NOT the pantry domain. `@dino/eval` doesn't depend on
 * `examples/pantry` (that would invert the dependency the milestone's package layout
 * draws: examples depend on packages, never the reverse), so every test in this
 * package that needs a real `Dino<I>` instance builds one against this tiny
 * "library" domain instead. Two intents, one fetch tool, one action tool, two
 * component types, three regions — just enough surface for the episode runner,
 * grounding, tiering and latency harnesses to exercise every frame kind
 * (`tool_call`/`tool_result`/`patches`/`prose`/`proposal`/`offer`/`failure`).
 */
import { z } from "zod";
import { defineIntents, createCatalogMeta, type ComponentMeta, type Layout, type SurfaceState } from "@dino/core";
import { createDino, defineTool, type Dino, type DinoConfig } from "@dino/core/server";

export type LibIntent = "FIND" | "BORROW";

export const libIntents = defineIntents({
  FIND: {
    what: "Look up whether a specific book is in the catalog, or where it sits.",
    not_for: "Borrowing a book (BORROW).",
    examples: ["is Dune on the shelf", "where is the dictionary"],
  },
  BORROW: {
    what: "Check a book out — a reversible action against the catalog.",
    not_for: "Looking a book up without checking it out (FIND).",
    examples: ["check out Dune for me", "borrow the dictionary"],
  },
});

export const shelfTableMeta: ComponentMeta<LibIntent> = {
  type: "ShelfTable",
  tier: 1,
  description: "A table of books with title, author and shelf location.",
  modes: ["FIND", "BORROW"],
  propsSchema: z.object({
    id: z.string(),
    caption: z.string(),
    records: z.array(z.object({ id: z.string(), primary: z.string(), secondary: z.string().optional() })),
  }),
};

export const statusTileMeta: ComponentMeta<LibIntent> = {
  type: "StatusTile",
  tier: 1,
  description: "A single-number summary tile.",
  modes: ["FIND", "BORROW"],
  propsSchema: z.object({ id: z.string(), label: z.string(), value: z.number() }),
  slot: "status",
};

export const libCatalog = createCatalogMeta<LibIntent>([shelfTableMeta, statusTileMeta]);

export const libLayout: Layout = {
  regions: {
    main: { kind: "stack", description: "The primary content of this turn." },
    status: { kind: "grid", columns: 2, description: "Summary tiles.", allow: ["StatusTile"] },
    aside: { kind: "stack", description: "A supplementary view beside the main content.", cardTarget: true },
  },
  default: "main",
};

interface LibRecord {
  id: string;
  title: string;
  author: string;
  shelf: string;
  available: boolean;
}

const LIBRARY: LibRecord[] = [
  { id: "book-1", title: "Dune", author: "Frank Herbert", shelf: "SF-12", available: true },
  { id: "book-2", title: "The Hobbit", author: "J.R.R. Tolkien", shelf: "FA-03", available: false },
  { id: "book-3", title: "Dictionary", author: "Merriam-Webster", shelf: "REF-01", available: true },
];

export const searchShelfTool = defineTool({
  name: "search_shelf",
  kind: "fetch" as const,
  scopes: ["catalog"],
  description: "Search the library catalog by title (case-insensitive substring match). Returns matching books with author, shelf location and availability.",
  input: z.object({ query: z.string().optional() }),
  run: async (input) => ({
    records: LIBRARY.filter((b) => !input.query || b.title.toLowerCase().includes(input.query.toLowerCase())).map((b) => ({
      id: b.id,
      sourceId: "search_shelf",
      kind: "book",
      title: b.title,
      updatedAt: "2026-10-01T00:00:00Z",
      fields: { author: b.author, shelf: b.shelf, available: b.available },
      source: { sourceId: "search_shelf", recordId: b.id, label: b.title },
    })),
  }),
});

export const borrowBookTool = defineTool({
  name: "borrow_book",
  kind: "action" as const,
  scopes: ["catalog"],
  description: "Check a book out of the library by id. Reversible — a return undoes it.",
  input: z.object({ bookId: z.string() }),
  reversible: true,
  summarize: (input) => `Borrow ${input.bookId}`,
  run: async (input) => {
    const book = LIBRARY.find((b) => b.id === input.bookId);
    if (!book) return { ok: false, detail: `no book "${input.bookId}"` };
    book.available = false;
    return { ok: true, detail: `${book.title} checked out`, patches: [] };
  },
});

export const libPrinciples: DinoConfig<LibIntent>["principles"] = {
  voice: "A quiet librarian. Lead with availability.",
  layout: libLayout,
  escalation: {
    takeoverMinConfidence: 0.75,
    offerMinConfidence: 0.5,
    examples: { text: ["is Dune in"], card: ["what's on the SF shelf"], takeover: ["help me plan a reading list"] },
  },
};

/** An empty starting surface with just a `root` — the same shape
 *  `examples/pantry/dino.turn.integration.test.ts`'s own `initialState()` uses, so a
 *  composer's `addComponent(parent: "root")` has somewhere to attach. `Root` is not a
 *  catalog entry; initial state is injected directly, never run through
 *  `validateProps` (only patches are). */
export function emptyLibState(): SurfaceState<LibIntent> {
  return {
    id: "s0",
    mode: "FIND",
    root: "root",
    components: { root: { id: "root", type: "Root", props: {}, children: [] } },
    data: {},
    provenance: {},
    revision: 0,
  };
}

export function buildLibDino(classifierFetch?: typeof fetch, composerFetch?: typeof fetch): Dino<LibIntent> {
  return createDino<LibIntent>({
    intents: libIntents,
    catalog: libCatalog,
    models: {
      classifier: { provider: "typesafe", apiKey: "fake-classifier-key", model: "jev-1.13.0", ...(classifierFetch ? { fetch: classifierFetch } : {}) },
      composer: { provider: "anthropic", apiKey: "fake-composer-key", model: "claude-opus-5", ...(composerFetch ? { fetch: composerFetch } : {}) },
    },
    tools: [searchShelfTool, borrowBookTool],
    principles: libPrinciples,
  });
}
