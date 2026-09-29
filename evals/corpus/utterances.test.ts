import { describe, expect, it } from "vitest";
import { MODES } from "@/contracts/surface";
import { MAX_CORPUS_SIZE, MIN_CORPUS_SIZE, UTTERANCE_CORPUS } from "./utterances";

describe("UTTERANCE_CORPUS", () => {
  it("clears the spec's 200-500 item floor and ceiling", () => {
    expect(UTTERANCE_CORPUS.length).toBeGreaterThanOrEqual(MIN_CORPUS_SIZE);
    expect(UTTERANCE_CORPUS.length).toBeLessThanOrEqual(MAX_CORPUS_SIZE);
  });

  it("has unique ids", () => {
    const ids = new Set(UTTERANCE_CORPUS.map((u) => u.id));
    expect(ids.size).toBe(UTTERANCE_CORPUS.length);
  });

  it("every gold mode is a real Mode", () => {
    for (const u of UTTERANCE_CORPUS) {
      expect(MODES).toContain(u.goldMode);
    }
  });

  it("covers all six modes with a non-trivial sample each", () => {
    const counts = new Map<string, number>();
    for (const u of UTTERANCE_CORPUS) counts.set(u.goldMode, (counts.get(u.goldMode) ?? 0) + 1);
    for (const mode of MODES) {
      expect(counts.get(mode) ?? 0).toBeGreaterThanOrEqual(8);
    }
  });

  it("includes a dedicated INVESTIGATE/COMPARE confusion block", () => {
    const confusable = UTTERANCE_CORPUS.filter((u) => u.confusablePair);
    expect(confusable.length).toBeGreaterThanOrEqual(10);
    for (const u of confusable) {
      expect(u.confusablePair).toContain(u.goldMode);
      expect(new Set(u.confusablePair)).toEqual(new Set(["INVESTIGATE", "COMPARE"]));
    }
  });

  it("has no exact-duplicate utterance text", () => {
    const texts = new Set(UTTERANCE_CORPUS.map((u) => u.text));
    expect(texts.size).toBe(UTTERANCE_CORPUS.length);
  });
});
