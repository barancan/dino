import { describe, it, expect } from "vitest";
import {
  surfacePatchSchema,
  surfaceStateSchema,
  intentResultSchema,
  intentFailureSchema,
  isIntentFailure,
  connectionStatusSchema,
  attentionItemSchema,
  exportManifestSchema,
  interactionStateSchema,
  inputEventSchema,
  ANTHROPIC_MODELS,
  OPENAI_MODELS,
  ANTHROPIC_DEFAULT_MODEL,
  JEV_DEFAULT_MODEL,
  MODES,
  RUNGS,
  type ResolveOutcome,
} from "./index";

const state = {
  id: "s1",
  mode: "INVESTIGATE" as const,
  root: "root",
  components: {
    root: { id: "root", type: "Timeline", props: {}, children: ["a"] },
    a: { id: "a", type: "MetricTile", props: { value: 7 } },
  },
  data: { cohorts: { churned: { count: 7 } } },
  provenance: {
    "/cohorts/churned/count": [
      { packId: "linear", recordId: "ISS-1", label: "DINO-1", href: "https://x" },
    ],
  },
  revision: 3,
};

describe("surface", () => {
  it("round-trips state losslessly through JSON", () => {
    const parsed = surfaceStateSchema.parse(state);
    expect(surfaceStateSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
  });

  it("discriminates every patch op", () => {
    const ops = [
      { op: "addComponent", id: "b", component: { id: "b", type: "Prose", props: {} } },
      { op: "updateProps", id: "a", props: { value: 8 } },
      { op: "removeComponent", id: "a" },
      { op: "moveComponent", id: "a", parent: "root", index: 0 },
      { op: "updateData", path: "/cohorts/churned/count", value: 8 },
      { op: "setMode", mode: "COMPARE" },
    ];
    for (const o of ops) expect(surfacePatchSchema.parse(o).op).toBe(o.op);
  });

  it("rejects an unknown op rather than coercing it", () => {
    expect(() => surfacePatchSchema.parse({ op: "nope", id: "a" })).toThrow();
  });

  it("rejects a negative revision", () => {
    expect(() => surfaceStateSchema.parse({ ...state, revision: -1 })).toThrow();
  });
});

describe("intent", () => {
  const ok = {
    mode: { choice: "COMPARE", probabilities: { COMPARE: 0.9 }, confidence: 0.88 },
    rung: { choice: "takeover", probabilities: { takeover: 0.8 }, confidence: 0.7 },
    continuity: { choice: "extend", probabilities: { extend: 0.95 }, confidence: 0.9 },
    scope: { choice: "linear", probabilities: { linear: 0.99 }, confidence: 0.97 },
    slots: { project: "nordic", owner: null },
    latencyMs: 114,
    modelVersion: JEV_DEFAULT_MODEL,
  };

  it("accepts a well-formed result", () => {
    expect(intentResultSchema.parse(ok).mode.choice).toBe("COMPARE");
  });

  it("rejects confidence outside 0..1", () => {
    expect(() =>
      intentResultSchema.parse({ ...ok, mode: { ...ok.mode, confidence: 1.4 } }),
    ).toThrow();
  });

  it("narrows failure from success without a fallback path", () => {
    const fail = intentFailureSchema.parse({
      failed: true, reason: "rate_limited", latencyMs: 12,
    });
    const outcomes: ResolveOutcome[] = [intentResultSchema.parse(ok), fail];
    expect(outcomes.filter(isIntentFailure)).toHaveLength(1);
  });

  it("pins a model version on every result", () => {
    expect(() => intentResultSchema.parse({ ...ok, modelVersion: undefined })).toThrow();
  });
});

describe("input events", () => {
  it("carries the rendered sentence on a manipulation, because a click is a sentence", () => {
    const e = inputEventSchema.parse({
      kind: "manipulation",
      componentId: "cohort-split",
      action: "filter",
      payload: { window: 60 },
      description: "Filtered to 7 accounts that churned within 60 days",
      at: "2026-09-29T00:00:00Z",
    });
    expect(e.kind === "manipulation" && e.description).toContain("churned");
  });

  it("stays valid without one, so the resolver works before a catalog exists", () => {
    expect(() =>
      inputEventSchema.parse({
        kind: "manipulation", componentId: "c", action: "sort",
        payload: {}, at: "2026-09-29T00:00:00Z",
      }),
    ).not.toThrow();
  });
});

describe("invariants encoded in the contracts", () => {
  it("connection status has no field that could carry a secret", () => {
    const status = connectionStatusSchema.parse({
      id: "anthropic", configured: true, maskedHint: "....4f2a",
      health: "ok", lastCheckedAt: "2026-09-29T00:00:00Z", lastError: null,
      settings: { model: ANTHROPIC_DEFAULT_MODEL },
    });
    for (const k of Object.keys(status)) {
      expect(["secret", "key", "apiKey", "token"]).not.toContain(k);
    }
  });

  it("an attention item must say why it surfaced", () => {
    const base = {
      record: {
        id: "1", packId: "linear", kind: "issue", title: "t",
        updatedAt: "2026-09-29T00:00:00Z", fields: {},
        source: { packId: "linear", recordId: "1", label: "DINO-1" },
      },
      rank: 1, since: "2026-09-20T00:00:00Z",
    };
    expect(attentionItemSchema.parse({ ...base, rules: ["assigned"] }).rules).toEqual([
      "assigned",
    ]);
    // No rule fired means it has no business ranking someone's morning.
    expect(() => attentionItemSchema.parse({ ...base, rules: [] })).toThrow();
  });

  it("an export always states when it was true", () => {
    const m = { surfaceId: "s1", componentTypes: ["Timeline"], recordCount: 7,
                sources: [], bytes: 1024 };
    expect(() => exportManifestSchema.parse(m)).toThrow();
    expect(exportManifestSchema.parse({ ...m, asOf: "2026-09-29T00:00:00Z" }).asOf)
      .toBeTruthy();
  });

  it("interaction state covers every phase that must hold live patches", () => {
    for (const s of ["idle", "hovering", "selecting", "manipulating"]) {
      expect(interactionStateSchema.parse(s)).toBe(s);
    }
  });
});

describe("model allowlist", () => {
  it("contains no constructed or date-suffixed ids", () => {
    for (const m of ANTHROPIC_MODELS) {
      expect(m.id).not.toMatch(/-\d{8}$/);
      expect(m.id).toMatch(/^claude-[a-z0-9-]+$/);
    }
  });

  it("has a default that actually exists in the list", () => {
    expect(ANTHROPIC_MODELS.map((m) => m.id)).toContain(ANTHROPIC_DEFAULT_MODEL);
  });

  it("records the per-model quirks the composer must not hardcode", () => {
    const haiku = ANTHROPIC_MODELS.find((m) => m.id === "claude-haiku-4-5");
    const fable = ANTHROPIC_MODELS.find((m) => m.id === "claude-fable-5-1");
    expect(haiku?.thinking).toBe("budget_tokens");
    expect(fable?.forcedToolChoice).toBe(false);
  });

  it("does not let a non-Anthropic model borrow Anthropic's thinking shape", () => {
    // thinking is a Messages API concept. OpenAI uses leveled reasoning.effort and
    // a classifier has neither. A plausible-looking placeholder is worse than a
    // gap a reader can see.
    for (const m of OPENAI_MODELS) expect(m.thinking).toBeUndefined();
  });

  it("pins Jev rather than tracking an alias", () => {
    expect(JEV_DEFAULT_MODEL).not.toContain("latest");
  });
});

describe("taxonomy", () => {
  it("keeps DECIDE out of the mode vocabulary", () => {
    expect(MODES).not.toContain("DECIDE");
  });
  it("keeps text as the bottom rung", () => {
    expect(RUNGS[0]).toBe("text");
  });
});
