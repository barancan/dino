# pantry — a dino example

A kitchen pantry app, local JSON, no external API. See `Docs/06-runtime-design.md`
("The example: `examples/pantry`") for what it's meant to prove.

## Running

```bash
pnpm install        # from the workspace root
pnpm --filter pantry dev
```

No model keys are required to boot: `/` renders the deterministic cold-start surface
(`dino.config.ts`'s `pantryColdStart`) with zero model calls. Add `TYPESAFE_API_KEY` /
`ANTHROPIC_API_KEY` to `.env.local` (see `.env.example`) for live turns.

## Browser guard

`@dino/core`'s `"./server"` export carries `"browser": null`
(`packages/core/package.json`), so a client bundle that imports `@dino/core/server`
should fail to resolve at build time — keys never reach the browser
(`Docs/decisions/0009-a-runtime-not-an-app.md`). `examples/pantry/scripts/guard.mjs`
proves this for real: it writes a throwaway `"use client"` page importing
`@dino/core/server`, runs a production `next build`, asserts the build **fails** with a
resolution error naming that import, and removes both the probe page and `.next/`
afterward — unconditionally, even if an assertion fails.

Run it directly (there is no `pnpm --filter pantry guard` script entry — adding one
would mean editing `examples/pantry/package.json`, which is off limits for M4; see
`Docs/06-runtime-design.md`'s M4 row and the milestone's own hard constraints):

```bash
node examples/pantry/scripts/guard.mjs
```

Exit code `0` means the guard passed (the build failed, for the right reason).
Exit code `1` means the guard itself failed — either the build unexpectedly
*succeeded* with the probe in place (the browser export guard regressed), or it failed
for an unrelated reason (a real break, not the guard working).

This is a full production build, slow relative to `pnpm -r test` — intentionally not
part of the default test suite. Run it by hand after touching `@dino/core`'s package
exports, `packages/core/src/index.ts`, or anything near the server/client split.
