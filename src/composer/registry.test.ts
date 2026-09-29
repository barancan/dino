import { describe, expect, it } from "vitest";
import { createComposerProvider } from "./registry";
import { ComposerProviderError } from "./errors";

describe("createComposerProvider", () => {
  it("builds a real anthropic ComposerProvider", () => {
    const provider = createComposerProvider("anthropic", { apiKey: "sk-test", catalogFor: () => [] });
    expect(provider.id).toBe("anthropic");
    expect(typeof provider.compose).toBe("function");
  });

  it("openai is a typed, honest failure rather than a silent no-op — no ai SDK was installed for this slice", async () => {
    const provider = createComposerProvider("openai", { apiKey: "sk-test", catalogFor: () => [] });
    expect(provider.id).toBe("openai");
    const iter = provider.compose({
      intent: {
        mode: { choice: "MONITOR", probabilities: {}, confidence: 1 },
        rung: { choice: "card", probabilities: {}, confidence: 1 },
        continuity: { choice: "extend", probabilities: {}, confidence: 1 },
        scope: { choice: "none", probabilities: {}, confidence: 1 },
        slots: {},
        latencyMs: 0,
        modelVersion: "jev-1.13.0",
      },
      state: null,
      records: [],
      validator: { validateProps: () => ({ ok: true }) },
      model: "gpt-6-sol",
    })[Symbol.asyncIterator]();
    await expect(iter.next()).rejects.toThrow(ComposerProviderError);
  });

  it("throws for a connection id that isn't a composer provider", () => {
    expect(() => createComposerProvider("linear", { apiKey: "x", catalogFor: () => [] })).toThrow();
  });
});
