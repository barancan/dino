import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { SurfaceState } from "../../contracts/surface";
import type { AnyTool } from "../../contracts/tool";
import { deriveScopeCandidates, describeScopeCandidates, NO_SCOPE } from "./scope";

type Intent = "FIND" | "PLAN" | "RESTOCK";

function tool(name: string, scopes: string[], description = ""): AnyTool {
  return {
    name,
    kind: "fetch",
    scopes,
    description,
    input: z.object({}),
    run: async () => ({ records: [] }),
  };
}

describe("deriveScopeCandidates", () => {
  it("is just NO_SCOPE with no state and no tools", () => {
    expect(deriveScopeCandidates(null, [])).toEqual([NO_SCOPE]);
  });

  // A SourceRef names the TOOL that produced a record; scopes are the tool's declared
  // scopes — different namespaces. The old expectation pinned the bug (tool names as
  // scope candidates). Fixed 2026-10-01 after the first live run surfaced it.
  it("maps provenance through the producing tool to its declared SCOPES (not its name), provenance ranked first", () => {
    const state: SurfaceState<Intent> = {
      id: "s1",
      mode: "FIND",
      root: "root",
      components: {},
      data: {},
      provenance: {
        "/a": [{ sourceId: "search_recipes", recordId: "r1", label: "x" }],
        "/b": [{ sourceId: "search_recipes", recordId: "r2", label: "y" }],
        "/c": [{ sourceId: "search_pantry", recordId: "r3", label: "z" }],
      },
      revision: 0,
    };
    const candidates = deriveScopeCandidates(state, [tool("search_pantry", ["pantry"]), tool("search_recipes", ["recipes"])]);
    expect(candidates).toEqual(["recipes", "pantry", "none"]);
  });

  it("caps at 8 scopes before appending NO_SCOPE", () => {
    const tools = Array.from({ length: 12 }, (_, i) => tool(`t${i}`, [`scope-${i}`]));
    const candidates = deriveScopeCandidates(null, tools);
    expect(candidates).toHaveLength(9);
    expect(candidates.at(-1)).toBe(NO_SCOPE);
  });

  it("does not duplicate a scope present in both provenance and a tool", () => {
    const state: SurfaceState<Intent> = {
      id: "s1",
      mode: "FIND",
      root: "root",
      components: {},
      data: { }, provenance: { "/a": [{ sourceId: "pantry", recordId: "r1", label: "x" }] },
      revision: 0,
    };
    const candidates = deriveScopeCandidates(state, [tool("t", ["pantry"])]);
    expect(candidates).toEqual(["pantry", NO_SCOPE]);
  });
});

describe("describeScopeCandidates", () => {
  it("builds { what } criteria from the descriptions of the tools that declare the scope, not a bare label", () => {
    const criteria = describeScopeCandidates(
      ["pantry", NO_SCOPE],
      [tool("expiring_items", ["pantry"], "Pantry items expiring within N days, soonest first.")],
    );
    expect(criteria.pantry).toEqual({ what: "Pantry items expiring within N days, soonest first." });
    expect(criteria[NO_SCOPE]).toBe("Not tied to any particular data scope.");
  });

  it("joins distinct descriptions when more than one tool declares the same scope", () => {
    const criteria = describeScopeCandidates(
      ["pantry"],
      [tool("search_pantry", ["pantry"], "Search the pantry by item name."), tool("expiring_items", ["pantry"], "Items expiring soon.")],
    );
    expect(criteria.pantry).toEqual({ what: "Search the pantry by item name. Items expiring soon." });
  });

  it("falls back to the bare scope label when no configured tool declares it (provenance-only scope)", () => {
    const criteria = describeScopeCandidates(["recipes"], []);
    expect(criteria.recipes).toBe("recipes");
  });

  it("never fabricates an examples field a tool's own description did not supply", () => {
    const criteria = describeScopeCandidates(["pantry"], [tool("search_pantry", ["pantry"], "Search the pantry by item name.")]);
    expect(criteria.pantry).not.toHaveProperty("examples");
  });
});
