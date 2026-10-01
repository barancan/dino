# M1 boundary — what it turned out to be

*Written after building M1, per the milestone's own requirement
(`Docs/06-runtime-design.md`): this is a record of what building the slice
taught us, not a plan.*

## The boundary

Five pieces, and the seams between them turned out to be sharper than the
design doc's prose implied:

```
DinoProvider (client)  <--NDJSON-->  handlers  -->  turn()  -->  resolver, composer loop
     |                                                              |
  owns ALL state                                            STATELESS per call
  (history, freeze queue,                                   (state passed in,
   transcript)                                                patches passed out)
```

- **`createDino`** is a boot-time validator and a closure factory. It holds
  no request state itself — every call to `resolve`/`turn` reads
  `config` (closed over) and the caller-supplied `state`/`recent`, and
  produces frames. Nothing about a turn survives between calls except what
  the caller (`DinoProvider`) chooses to remember.
- **The resolver** (`server/resolver/resolve.ts`) is a pure async function:
  `(event, state, recent, deps) -> ResolveOutcome<I>`. It never mutates
  `state`; it only *reads* it (to build the projection and scope
  candidates). This was already true in `feature/poc-implementation` and
  didn't change.
- **The composer loop** (`server/composer/loop.ts`) is a pure async
  generator: `(ComposeLoopInput<I>) -> AsyncGenerator<ComposeFrame<I>>`. It
  is handed an *already-classified* intent and an *already-scoped* tool
  list — scope pre-selection is `turn()`'s job, not the loop's. The loop
  itself doesn't know what a "turn" is; it knows how to run one bounded
  conversation with one model and stop.
- **`turn()`** is the only thing that sequences resolve → scope
  pre-selection → compose. It is where those two previously-independent
  pieces (in the POC: two separate route handlers, `/api/resolve` and
  `/api/compose`, called separately by the shell) became one generator. That
  collapse is the actual, concrete meaning of "the boundary that exists" ADR
  0008 asked this slice to find, rather than to specify up front.
- **`handlers`** is a thin, almost mechanical adapter: parse the request,
  call `turn()`, wrap the generator in NDJSON bytes. It carries no logic of
  its own beyond routing on the pathname suffix (`.../turn`, `.../health`).
- **`DinoProvider`** is where all the state actually lives on the client:
  `SurfaceHistory` (via the surface engine's `commit`), the interaction
  freeze queue, `recentIntents`, and the transcript. `dino.turn()` being
  stateless is what makes this possible — the server never needs to
  remember a session; the client resends `state` every turn, same as the
  POC's shell already did for `/api/compose`.

The sharpest part of the boundary, in one sentence: **everything under
`@dino/core/server` is a pure function of its inputs; everything that
remembers anything lives in `DinoProvider`.** That wasn't fully decided
going in — `coldStart()` on the `Dino<I>` interface look almost stateful,
and it would have been easy to let `createDino` cache a "current surface"
internally. It doesn't, and the moment `resolve`/`turn` took `state` as an
explicit parameter (matching the design's own `Dino<I>` interface) rather
than reading it off the instance, that possibility closed on its own.

## What surprised me

**`TurnFrame` had to move to the isomorphic root, not stay under
`./server`.** I first defined it in `server/dino.ts`, since it's produced
entirely server-side. But `DinoClient.turn()` (client code, `@dino/react`)
needs the *shape* to parse the NDJSON stream — and that's data, not a
secret, exactly like `SurfaceState`/`SurfacePatch` already live at the
root. It now lives in `packages/core/src/contracts/frame.ts`. This wasn't
named anywhere in the design's generics section (`SurfaceState`,
`SurfacePatch`, `ComponentMeta.modes`, `IntentResult`, `ComposeInput`,
`ComposeFrame`, `Dino`, `DinoClient` are listed; `TurnFrame` doesn't exist
in that list because the design predates the M1 collapse of resolve+compose
into one stream) — a real, if small, contract gap the M0 audit couldn't
have found because the type didn't exist yet.

**The single-emit-tool collapse.** The POC's composer offered the model a
choice between two tools depending on the resolver's `rung` classification:
`emit_prose_answer` (rung `text`, canvas untouched) or
`emit_surface_patches` (everything else). M1 explicitly excludes "the
3-rung gate policy," and once I actually built the bounded tool loop, it
became clear that keeping two tools would have meant building exactly that
policy (which tool to offer, based on a gate decision this milestone isn't
implementing) as an unavoidable side effect. So M1 has **one** emit tool.
A plain-text answer is just another catalog component (`Answer`, wrapping
`Prose`) the composer can `addComponent` like anything else. This is a
real, deliberate narrowing of the POC's composer, not an oversight — but it
means the M2 gate work will need to reintroduce the rung-aware tool
offering, not just the take/offer/text banding.

**Turbopack's `turbopack.root` was wrong in the M0 scaffold, and nothing
caught it until I actually ran `pnpm dev`.** `next.config.ts` set
`turbopack: { root: import.meta.dirname }` — the app's own directory. In a
pnpm workspace, `node_modules/next` under `examples/pantry` is a symlink
into the workspace root's `.pnpm` store, which sits *outside* that
directory; Turbopack's hermetic build refuses to follow a symlink out of
its configured root and fails with "Could not find the Next.js package."
Typecheck and `vitest run` never exercise Next's own bundler, so this was
invisible until Level 2's "actually run it" step. Fixed by pointing
`turbopack.root` at the actual workspace root
(`path.join(import.meta.dirname, "..", "..")`) — the one config file this
milestone's hard constraints didn't protect, and the one that needed
fixing.

## A contract that fought me

**The surface engine (`packages/core/src/surface`, moved verbatim at M0)
is not generic over `I`.** `SurfaceHistory`, `createHistory`, and `commit`
all operate on the *default* `SurfaceState`/`SurfacePatch` (i.e.
`I = string`) — this was already true before M1 and is out of scope to
change (it's frozen, moved-verbatim engine code). Meanwhile everything M1
added on top — `dispatchManipulation`, the freeze queue,
`DinoProvider`'s own state — is generic over the developer's real `I`. The
design's own generics section anticipates part of this ("`I`... does *not*
touch... the freeze queue"), which in hindsight was telling me the freeze
queue should have stayed non-generic too, matching the engine underneath
it. I made it generic anyway, for a stronger public `useDino<Intent>()`
type at the React boundary, and the cost is three narrowing casts in
`DinoProvider.tsx` at the exact points where `SurfaceHistory`'s
`SurfaceState` (I = string) meets a call that wants `SurfaceState<I>`
(`dispatchManipulation`, `client.turn`, the exposed context value). Each
cast is commented in place with why it's safe (an `I extends string`
value is always a valid `string`, so the widen going into the engine is
sound; the narrow coming out is asserted, not proven, but every value that
flows through it originated as `SurfaceState<I>`). If M2 needs to touch the
engine for another reason, reconciling this — either generalize the engine
or de-generalize the freeze queue to match it — is worth doing deliberately
rather than accreting more casts.

**`resolver/scope.ts` is listed as both "verbatim" and "rewritten" in
`Docs/06-runtime-design.md`, "What moves."** I treated it as rewritten
(the M1 scope section is explicit: "scope candidates from `tools[].scopes`"),
since the verbatim version has no way to derive candidates from a tool
registry that didn't exist in the POC's contracts. Flagging this as a
literal inconsistency in the frozen design doc, per the instruction not to
paper over a wrong design while building against it.

## What I could not do, and why

- **`useDinoIntent()`** — not built. M1's explicit `@dino/react` scope list
  names `useDino()` only; `useDinoIntent()` appears in the design doc's
  cross-milestone "Verification" section, not the M1 row. `useDino()`'s
  `transcript` already carries every turn's `ResolveOutcome<I>` via its
  `resolve` frame, so the data `useDinoIntent()` would expose already
  exists — adding the hook itself is small, deliberately left for whenever
  M2's gate work gives it a real consumer.
- **`coldStart()`, action tools, proposals, the 3-rung gate policy, `card`
  restriction, multiple regions, `composable` enforcement, OpenAI, Tier 3,
  export, pinning, `@dino/eval`** — all explicitly out of scope; each has
  its seam in the types (`coldStart` returns `null`; `AnyTool` is `FetchTool`
  only; `gate()` is built, tested, and unused by `turn()`; `principles.layout`
  is accepted but only its region *names* are read) and nothing is built
  behind any of them.
- **Level 3 (real Jev + real Claude) was not run** — no live API keys exist
  in this environment. Everything up to the HTTP boundary is exercised for
  real (the actual `@anthropic-ai/sdk` and `@typesafe-ai/sdk` clients, real
  request construction, real SSE/JSON parsing) against a fake `fetch`; only
  the network call itself is faked. See below for the exact commands to
  run Level 3 once keys exist.

## Running Level 3

```bash
cd examples/pantry
cp .env.example .env.local
# edit .env.local: TYPESAFE_API_KEY=..., ANTHROPIC_API_KEY=...
pnpm dev
# open http://localhost:3000, type "do we have paprika", then
# "only things expiring this week"
```

No code change is required — `dino.config.ts` already reads both keys from
`process.env`. To confirm the same two utterances programmatically instead
of by hand, drop the `fetch` overrides from
`examples/pantry/dino.turn.integration.test.ts`'s `buildDino()` calls (or
add a second, key-gated test file) so `createJevCaller`/the `Anthropic`
client fall back to real network calls.

## M3 addendum: the boundary's sharpest sentence gets one scoped exception

This doc's own claim, above, was absolute: "everything under
`@dino/core/server` is a pure function of its inputs; everything that
remembers anything lives in `DinoProvider`." Building the approval gate
(`Docs/08-actions-and-freeze.md`) broke that, narrowly and deliberately.

`createDino` now closes over a `ProposalStore` (`server/proposals.ts`) —
one in-memory `Map<id, ActionProposal>` per `Dino<I>` instance, created
once at `createDino()` time and mutated across calls: `turn()`'s composer
loop writes to it (`proposals.create`) when the model proposes an action,
and `dino.proposals.approve`/`reject` (and their HTTP handlers) both read
and write it afterward, on a SEPARATE request. That is real state
surviving between calls to the same instance — something `resolve`/`turn`
alone never needed, and something this doc's M1-era claim says shouldn't
exist under `./server` at all.

The exception is scoped on purpose: it is not surface state, not session
state, not a transcript — a persistent `ProposalStore` is explicitly out
of M3's scope (`Docs/06-runtime-design.md`'s milestone row), so what exists
today is the smallest possible amount of memory the approval gate cannot
function without (an id has to resolve to the SAME proposal across the
"propose" and "approve" requests, and nothing else holds that link). A
future milestone replacing this with a persistent store changes `server/
proposals.ts`'s internals, not `Dino<I>`'s public shape (`proposals:
{ approve, reject, get }` stays the same either way) — the seam is already
exactly where it would need to be.
