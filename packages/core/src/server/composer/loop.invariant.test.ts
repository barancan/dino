import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The static half of the M3 invariant test
 * (`Docs/06-runtime-design.md`'s "Done when" (g): "a static assertion that
 * `loop.ts` contains no call to `.run(` on an action tool, plus the
 * runtime spy" — the runtime spy lives in
 * `examples/pantry/dino.turn.integration.test.ts`, which has a real
 * `ActionTool` to spy on; this file only has `loop.ts`'s own source text).
 *
 * This doesn't just grep for "no `.run(`" (there IS one — the fetch-tool
 * path needs it). It asserts the file's STRUCTURE: there is exactly one
 * `.run(` call, the action-tool branch (identified by its `tool.kind ===
 * "action"` guard) appears in the source BEFORE it, that branch always
 * exits via `continue` and never falls through, and the branch's own text
 * contains no `.run(` substring at all. If a future edit added a second
 * `tool.run(` call, or moved one above the action branch, or let the
 * action branch fall through to the fetch branch, this test fails — it is
 * actively trying to find a path from an action `tool_use` to `.run(` and
 * failing to.
 */
describe("loop.ts: structural unreachability of ActionTool.run", () => {
  const loopSource = readFileSync(fileURLToPath(new URL("./loop.ts", import.meta.url)), "utf-8");

  it('contains exactly one `.run(` call on a tool, in the fetch-tool branch', () => {
    const matches = [...loopSource.matchAll(/\btool\.run\(/g)];
    expect(matches).toHaveLength(1);
  });

  it('the action-tool branch (tool.kind === "action") never reaches `.run(` — it always `continue`s first', () => {
    const actionGuardIndex = loopSource.indexOf('if (tool.kind === "action")');
    expect(actionGuardIndex).toBeGreaterThan(-1);

    const runCallIndex = loopSource.indexOf("tool.run(");
    expect(runCallIndex).toBeGreaterThan(-1);

    // The action branch appears BEFORE the one .run( call in the source —
    // it is not dead code placed after an early return that would make
    // order irrelevant; the loop body executes top to bottom per tool_use.
    expect(actionGuardIndex).toBeLessThan(runCallIndex);

    // Extract the action branch's own block (from its guard to the single
    // `continue;` that ends it) and assert no `.run(` appears inside it.
    const continueIndex = loopSource.indexOf("continue;", actionGuardIndex);
    expect(continueIndex).toBeGreaterThan(-1);
    expect(continueIndex).toBeLessThan(runCallIndex);
    const actionBranchText = loopSource.slice(actionGuardIndex, continueIndex);
    expect(actionBranchText).not.toContain(".run(");
    // And it does create a proposal — the actual replacement for the call
    // it is not making.
    expect(actionBranchText).toContain("input.proposals.create(");
  });

  it("the ONLY place in this whole package that calls `ActionTool.run` is server/proposals.ts's approve()", () => {
    const proposalsSource = readFileSync(fileURLToPath(new URL("../proposals.ts", import.meta.url)), "utf-8");
    const matches = [...proposalsSource.matchAll(/\btool\.run\(/g)];
    expect(matches).toHaveLength(1);
    // It's inside `approve`, not `create`/`reject`/`get`.
    const approveIndex = proposalsSource.indexOf("async function approve(");
    const rejectIndex = proposalsSource.indexOf("function reject(");
    const runIndex = proposalsSource.indexOf("tool.run(");
    expect(runIndex).toBeGreaterThan(approveIndex);
    expect(runIndex).toBeLessThan(rejectIndex);
  });
});
