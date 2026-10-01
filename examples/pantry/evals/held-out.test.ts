/**
 * Asserts the M5 corpus (`corpus.ts`) stays STRICTLY held out from every other
 * source of example utterances in the pantry example, per
 * `Docs/06-runtime-design.md`'s M5 row: nothing here may reuse a string from
 * `dino.intents.ts`'s `examples`, `principles.escalation.examples`, or
 * `classify.live.test.ts`'s utterances — so the live gate check (M4) and this
 * corpus's real curve (M5) are independent evidence, not the same handful of
 * sentences counted twice.
 */
import { describe, expect, it } from "vitest";
import { intents } from "../dino.intents";
import { principles } from "../dino.config";
import { utterances as liveGateUtterances } from "../classify.live.utterances";
import { corpus } from "./corpus";

function intentExampleStrings(): string[] {
  const out: string[] = [];
  for (const name of intents.names) {
    const criteria = intents.criteria[name];
    if (typeof criteria !== "string" && criteria.examples) out.push(...criteria.examples);
  }
  return out;
}

function escalationExampleStrings(): string[] {
  const examples = principles.escalation.examples;
  if (!examples) return [];
  return [...(examples.text ?? []), ...(examples.card ?? []), ...(examples.takeover ?? [])];
}

describe("the eval corpus is held out from every other example source", () => {
  it("has at least 200 items", () => {
    expect(corpus.length).toBeGreaterThanOrEqual(200);
  });

  it("has at least 200 and at most 300 items", () => {
    expect(corpus.length).toBeGreaterThanOrEqual(200);
    expect(corpus.length).toBeLessThanOrEqual(300);
  });

  it("covers all three intents, an ambiguous slice, and an injection slice", () => {
    const modes = new Set(corpus.map((c) => c.mode));
    expect(modes).toEqual(new Set(["FIND", "PLAN", "RESTOCK"]));
    expect(corpus.some((c) => c.category === "ambiguous")).toBe(true);
    expect(corpus.some((c) => c.category === "injection")).toBe(true);
  });

  it("every item id is unique", () => {
    const ids = corpus.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("does not reuse any string from dino.intents.ts's `examples`", () => {
    const heldOut = new Set(intentExampleStrings());
    expect(heldOut.size).toBeGreaterThan(0); // sanity: the held-out set itself isn't empty
    const collisions = corpus.filter((c) => heldOut.has(c.text));
    expect(collisions.map((c) => c.text)).toEqual([]);
  });

  it("does not reuse any string from principles.escalation.examples", () => {
    const heldOut = new Set(escalationExampleStrings());
    expect(heldOut.size).toBeGreaterThan(0);
    const collisions = corpus.filter((c) => heldOut.has(c.text));
    expect(collisions.map((c) => c.text)).toEqual([]);
  });

  it("does not reuse any utterance from classify.live.test.ts", () => {
    const heldOut = new Set(liveGateUtterances.map((u) => u.text));
    expect(heldOut.size).toBeGreaterThan(0);
    const collisions = corpus.filter((c) => heldOut.has(c.text));
    expect(collisions.map((c) => c.text)).toEqual([]);
  });

  it("every corpus text is unique within the corpus itself", () => {
    const texts = corpus.map((c) => c.text);
    expect(new Set(texts).size).toBe(texts.length);
  });
});
