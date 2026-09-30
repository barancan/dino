import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineIntents } from "../contracts/intent";
import { createCatalogMeta } from "../catalog/catalogMeta";
import type { AnyTool } from "../contracts/tool";
import { createDino } from "./dino";

const intents = defineIntents({ FIND: "find it", PLAN: "plan it", RESTOCK: "restock it" });

function baseConfig() {
  return {
    intents,
    catalog: createCatalogMeta<"FIND" | "PLAN" | "RESTOCK">([]),
    models: {
      classifier: { provider: "typesafe" as const, apiKey: "", model: "jev-1.13.0" },
      composer: { provider: "anthropic" as const, apiKey: "", model: "claude-opus-5" },
    },
    tools: [] as AnyTool[],
    principles: { voice: "quiet" },
  };
}

describe("createDino: eager validation — fail at boot, not at first request", () => {
  it("throws on an unknown composer model id", () => {
    const config = baseConfig();
    config.models.composer.model = "gpt-not-a-claude-model";
    expect(() => createDino(config)).toThrow(/not in the Anthropic model allowlist/);
  });

  it("throws on duplicate tool names", () => {
    const config = baseConfig();
    const tool: AnyTool = { name: "dup", kind: "fetch", scopes: [], description: "", input: z.object({}), run: async () => ({ records: [] }) };
    config.tools = [tool, { ...tool }];
    expect(() => createDino(config)).toThrow(/duplicate tool name/);
  });

  it("throws when a catalog entry declares an intent outside the taxonomy", () => {
    const config = baseConfig();
    config.catalog = createCatalogMeta([
      { type: "X", tier: 1, description: "", modes: ["NOPE"] as never, propsSchema: z.object({}) },
    ]);
    expect(() => createDino(config)).toThrow(/is not one of intents.names/);
  });

  it("does NOT throw when keys are missing — not_configured is a runtime state, not a boot error", () => {
    expect(() => createDino(baseConfig())).not.toThrow();
  });
});

describe("createDino: health()", () => {
  it("reports configured status per role with no key in the payload", () => {
    const config = baseConfig();
    config.models.classifier.apiKey = "secret-classifier-key";
    const dino = createDino(config);
    const health = dino.health();
    expect(health).toEqual({
      classifier: { provider: "typesafe", configured: true },
      composer: { provider: "anthropic", configured: false },
    });
    expect(JSON.stringify(health)).not.toContain("secret-classifier-key");
  });
});

describe("createDino: handlers.fetch", () => {
  it("GET .../health returns typed status", async () => {
    const dino = createDino(baseConfig());
    const res = await dino.handlers.fetch(new Request("http://localhost/api/dino/health"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.classifier.configured).toBe(false);
  });

  it("404s an unknown route", async () => {
    const dino = createDino(baseConfig());
    const res = await dino.handlers.fetch(new Request("http://localhost/api/dino/nope"));
    expect(res.status).toBe(404);
  });

  it("POST .../turn with an unconfigured classifier streams a not_configured failure frame", async () => {
    const dino = createDino(baseConfig());
    const res = await dino.handlers.fetch(
      new Request("http://localhost/api/dino/turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ event: { kind: "utterance", text: "hi", at: "2026-09-30T00:00:00Z" }, state: null, recentIntents: [] }),
      }),
    );
    expect(res.status).toBe(200);
    const text = await res.text();
    const lines = text.trim().split("\n").map((l) => JSON.parse(l));
    expect(lines.some((f) => f.kind === "failure" && f.reason === "not_configured")).toBe(true);
  });
});
