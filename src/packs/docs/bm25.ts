/**
 * Okapi BM25 over title, headings and body. Lexical only — no vector DB, no
 * embeddings. ~200 documents does not warrant that machinery, and it would
 * be complexity theatre at this corpus size (`Docs/01-architecture.md`,
 * "Capability Pack contract"; `Docs/04-implementation-spec.md`, Agent B).
 *
 * Field weighting is done by term repetition (title terms counted 3x,
 * heading terms 2x, body terms 1x) rather than a full BM25F implementation —
 * simpler code, same effect on ranking, and appropriate for a corpus this
 * size. See `Docs/packs.md`.
 */

const TOKEN_PATTERN = /[a-z0-9]+/g;
const TITLE_WEIGHT = 3;
const HEADING_WEIGHT = 2;
const K1 = 1.2;
const B = 0.75;

export function tokenize(text: string): string[] {
  return text.toLowerCase().match(TOKEN_PATTERN) ?? [];
}

function repeat(tokens: string[], times: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < times; i++) out.push(...tokens);
  return out;
}

export interface Bm25Document {
  id: string;
  title: string;
  headings: string[];
  body: string;
}

interface IndexedEntry {
  id: string;
  termFreq: Map<string, number>;
  length: number;
}

export interface Bm25Hit {
  id: string;
  score: number;
}

export class Bm25Index {
  #entries: IndexedEntry[];
  #documentFrequency = new Map<string, number>();
  #averageLength: number;

  constructor(docs: Bm25Document[]) {
    this.#entries = docs.map((doc) => {
      const weighted = [
        ...repeat(tokenize(doc.title), TITLE_WEIGHT),
        ...repeat(tokenize(doc.headings.join(" ")), HEADING_WEIGHT),
        ...tokenize(doc.body),
      ];
      const termFreq = new Map<string, number>();
      for (const term of weighted) {
        termFreq.set(term, (termFreq.get(term) ?? 0) + 1);
      }
      for (const term of termFreq.keys()) {
        this.#documentFrequency.set(term, (this.#documentFrequency.get(term) ?? 0) + 1);
      }
      return { id: doc.id, termFreq, length: weighted.length };
    });

    const totalLength = this.#entries.reduce((sum, e) => sum + e.length, 0);
    this.#averageLength = this.#entries.length > 0 ? totalLength / this.#entries.length : 0;
  }

  search(queryText: string, limit?: number): Bm25Hit[] {
    const queryTerms = [...new Set(tokenize(queryText))];
    if (queryTerms.length === 0) return [];
    const n = this.#entries.length;
    const avgLength = this.#averageLength || 1;

    const hits: Bm25Hit[] = [];
    for (const entry of this.#entries) {
      let score = 0;
      for (const term of queryTerms) {
        const df = this.#documentFrequency.get(term) ?? 0;
        const tf = entry.termFreq.get(term) ?? 0;
        if (df === 0 || tf === 0) continue;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        const denom = tf + K1 * (1 - B + B * (entry.length / avgLength));
        score += idf * ((tf * (K1 + 1)) / denom);
      }
      if (score > 0) hits.push({ id: entry.id, score });
    }

    hits.sort((a, b) => b.score - a.score);
    return typeof limit === "number" ? hits.slice(0, limit) : hits;
  }
}
