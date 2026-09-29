import { describe, it, expect } from "vitest";
import { connectionIdSchema } from "@/contracts";
import { PROVIDER_REGISTRY, getProviderSpec } from "./providers/registry";

describe("provider registry", () => {
  it("has one ProviderSpec per ConnectionId — a registry, not a hardcoded pair", () => {
    for (const id of connectionIdSchema.options) {
      const spec = getProviderSpec(id);
      expect(spec.id).toBe(id);
      expect(typeof spec.label).toBe("string");
      expect(spec.label.length).toBeGreaterThan(0);
    }
  });

  it("every model-bearing provider's defaultModel is actually in its own list", () => {
    for (const id of connectionIdSchema.options) {
      const spec = PROVIDER_REGISTRY[id];
      if (spec.models.length === 0) continue; // linear, docs: no models
      expect(spec.models.map((m) => m.id)).toContain(spec.defaultModel);
    }
  });

  it("no OpenAI model id is constructed or date-suffixed (mirrors the Anthropic list's invariant)", () => {
    const spec = PROVIDER_REGISTRY.openai;
    expect(spec.models.length).toBeGreaterThan(0);
    for (const m of spec.models) {
      expect(m.id).not.toMatch(/-\d{4}-\d{2}-\d{2}$/);
      expect(m.id).toMatch(/^gpt-[a-z0-9-]+$/);
    }
  });

  it("typesafe's model list is exactly the pinned Jev version — no jev-latest", () => {
    const spec = PROVIDER_REGISTRY.typesafe;
    expect(spec.models.map((m) => m.id)).toEqual(["jev-1.13.0"]);
    expect(spec.defaultModel).toBe("jev-1.13.0");
  });

  it("anthropic's settingsSchema only accepts ids from its own allowlist", () => {
    const spec = PROVIDER_REGISTRY.anthropic;
    expect(() => spec.settingsSchema.parse({ model: "claude-opus-5" })).not.toThrow();
    expect(() => spec.settingsSchema.parse({ model: "claude-nonexistent" })).toThrow();
  });

  it("docs settingsSchema rejects settings with no root/allowlist at all", () => {
    const spec = PROVIDER_REGISTRY.docs;
    expect(() => spec.settingsSchema.parse({})).toThrow();
  });
});
