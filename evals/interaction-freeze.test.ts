import { describe, it } from "vitest";

/**
 * Spec item 10: "drive external changes at a high rate while scripted
 * interaction runs, and assert nothing moves under the pointer." This is
 * ADR 0006 ("Surfaces are live everywhere, with interaction freeze") as an
 * eval, and per the spec's own sequencing note it "exercises G" — the app
 * shell (`src/shell/**`), which owns the patch queue and drain policy
 * (ADR 0006: "The shell owns a patch queue with a drain policy gated on
 * interaction state"). No shell exists in this worktree yet, so there is no
 * queue to drive against.
 *
 * `describe.skip` so this shows as a visible, counted skip rather than
 * silently missing. Shape to fill in once G lands:
 *
 *   1. Construct a `SurfaceState` with an interactive `RecordList` (as
 *      `evals/lib/latency.ts` already does for its fastPath timing).
 *   2. Call `ctx.reportInteraction("selecting")` (or "hovering") to put the
 *      shell's interaction state into a non-idle mode — this is the exact
 *      hook ADR 0006 requires every Tier 1 primitive to call
 *      ("Primitives must report interaction begin/end. This is a Tier 1
 *      contract obligation, not an optional nicety").
 *   3. While still non-idle, fire a burst of simulated `ExternalChange`
 *      patches (`src/contracts/lifecycle.ts`) at a high rate through the
 *      shell's queue.
 *   4. Assert: (a) the component currently under interaction has not
 *      re-rendered with different content mid-interaction, (b) sort/rank
 *      order hasn't changed under it, (c) once `reportInteraction("idle")`
 *      fires, the queued patches drain and the surface reflects every one
 *      of them.
 *
 * This needs the real shell's queue, not a hand-rolled substitute — a stub
 * queue here would test this file's own stub, not G's actual drain policy,
 * which is the entire point of the assertion.
 */
describe.skip("interaction freeze under load (spec item 10) — blocked on Agent G", () => {
  it("nothing moves under an active pointer while external changes queue, and the queue drains cleanly on release", () => {
    // Intentionally not implemented — see the module doc.
  });
});
