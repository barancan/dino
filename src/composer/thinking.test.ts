import { describe, expect, it } from "vitest";
import { ANTHROPIC_MODELS } from "@/contracts/provider";
import { resolveThinking } from "./thinking";

describe("resolveThinking", () => {
  it("resolves adaptive models to {type: adaptive}", () => {
    const opus = ANTHROPIC_MODELS.find((m) => m.id === "claude-opus-5")!;
    expect(resolveThinking(opus)).toEqual({ type: "adaptive" });
  });

  it("resolves budget_tokens models (haiku) to {type: enabled, budget_tokens}", () => {
    const haiku = ANTHROPIC_MODELS.find((m) => m.id === "claude-haiku-4-5")!;
    const resolved = resolveThinking(haiku);
    expect(resolved?.type).toBe("enabled");
    expect(resolved && "budget_tokens" in resolved && resolved.budget_tokens).toBeGreaterThan(0);
  });

  it("returns undefined for a model with no thinking config", () => {
    expect(resolveThinking({ id: "x", label: "x", contextWindow: 1000 })).toBeUndefined();
  });

  it("every model in the Anthropic allowlist resolves without throwing", () => {
    for (const model of ANTHROPIC_MODELS) {
      expect(() => resolveThinking(model)).not.toThrow();
    }
  });
});
