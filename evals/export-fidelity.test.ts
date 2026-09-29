import { describe, it } from "vitest";

/**
 * Spec item 9: "for a sample of surfaces, export and assert the file
 * renders and its `fastPath` interactions still work WITH THE NETWORK
 * DISABLED. An export that needs the internet is a failed export."
 *
 * The spec's own sequencing note says this explicitly: "Items 9 and 10...
 * exercise J and G respectively and land once those packages do." Agent J
 * (`src/export/**`, `app/api/export/route.ts`) does not exist in this
 * worktree — there is no `ExportManifest` producer to point this at yet.
 *
 * `describe.skip` (not deleted, not a TODO comment) so this shows up as a
 * visible, counted skip in `npx vitest run` rather than silently missing —
 * and so the shape below is ready to fill in the moment J lands:
 *
 *   1. Export a sample of the episode-runner's `finalState`s (already real
 *      `SurfaceState`s, from `evals/lib/episode-runner.ts`) through J's
 *      real export route.
 *   2. Load the resulting HTML file in a DOM (jsdom is already a
 *      dependency here — no new package needed for THIS part).
 *   3. With `fetch`/`XMLHttpRequest`/WebSocket globals stubbed to throw,
 *      exercise each exported component's `fastPath` interactions (the
 *      same `ManipulationSpec.fastPath` functions
 *      `evals/lib/latency.ts` already calls directly) and assert the DOM
 *      updates.
 *   4. Assert the page never makes a network call at all during the whole
 *      sequence.
 *
 * Playwright is listed as a dependency for this package but is NOT
 * installed and the brief for this eval harness says not to add
 * dependencies. Steps 1-3 above don't need a real browser — jsdom + the
 * exported file's own inline JS (per ADR 0007, a self-contained HTML file,
 * no bundler-relative asset loading) should suffice for DOM assertions.
 * If J's real export turns out to need a real browser engine (e.g. real
 * layout/paint, not just DOM structure and event handling) to verify
 * fidelity, that specific need should be raised explicitly when J lands,
 * not assumed now.
 */
describe.skip("export fidelity (spec item 9) — blocked on Agent J", () => {
  it("a sample of exported surfaces render and their fastPath interactions work with the network disabled", () => {
    // Intentionally not implemented — see the module doc.
  });
});
