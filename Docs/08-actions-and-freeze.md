# M3 — actions, the approval gate, and the contract freeze

*Written after building M3, per the milestone's own requirement
(`Docs/06-runtime-design.md`): a record of what the slice turned out to be,
not a plan. As of this milestone, `DinoConfig`, `ComposeFrame` and
`AnyTool` are FROZEN (ADR 0008) — a further change to any of the three
needs an ADR.*

## Why `ActionTool.run` is unreachable from the model

The claim ("The tools inversion", `Docs/06-runtime-design.md`) is
structural, not prompt discipline: there is no code path from a model's
`tool_use` block to `ActionTool.run`. Here is the whole path, traced.

**Inside the composer loop (`packages/core/src/server/composer/loop.ts`).**
When the model emits a `tool_use`, the loop looks the tool up by name in
`input.tools` (`AnyTool[]`) and validates its input against the tool's own
Zod schema. Then:

```ts
if (tool.kind === "action") {
  const summary = tool.summarize(parsedInput.data);
  const proposal = input.proposals.create(tool, parsedInput.data, summary);
  turnProposals.push(proposal);
  toolResults.push({ type: "tool_result", tool_use_id: block.id, content: `Proposed as ${proposal.id}: ...` });
  yield { kind: "proposal", proposal };
  continue;                         // <- never falls through
}

// tool.kind === "fetch" here — the ONLY `.run(` call this file makes.
const result = await tool.run(parsedInput.data, {});
```

`AnyTool = FetchTool | ActionTool` (contracts/tool.ts) is a closed union
with exactly two members, both carrying a `kind` discriminant. The `action`
branch always `continue`s — there is no fall-through, no shared code path
after it that could reach `.run(`. This isn't a convention the branch
*happens* to follow; it's the only way the function compiles, because
`tool.run` inside that branch would be `ActionTool["run"]`, which the
branch never calls.

**The ONLY caller of `ActionTool.run` in the whole package** is
`packages/core/src/server/proposals.ts`'s `approve()`:

```ts
const tool = tools.find((t): t is ActionTool => t.kind === "action" && t.name === proposal.actionName);
const result = await tool.run(proposal.params, {});
```

`approve()` is reachable from exactly two places: `dino.proposals.approve(id)`
(the public method on the `Dino<I>` instance, `server/dino.ts`) and
`POST /proposals/:id/approve` (the HTTP handler, which calls nothing but
`proposalStore.approve(id)`). Neither is a tool offered to the model —
`approve` never appears in the Anthropic `tools` array the composer loop
builds. The `id` it needs is one the server generated when the proposal was
created; nothing in a `tool_use` block, and nothing the model emits, can
cause `approve` to run inside the same turn that proposed the action. A
human (or a client acting on a human's click) has to make a SEPARATE
request, after the fact, naming an id the server already knows about.

**Enforcement, not just argument.** Two tests back this up:

- `examples/pantry/dino.turn.integration.test.ts` (Level 1a) runs a real
  turn with a real `ActionTool` (`adjustStockTool`), spies on its `.run`,
  and asserts the spy has zero calls after a turn that proposes it — the
  runtime half.
- `packages/core/src/server/composer/loop.invariant.test.ts` is the static
  half: it reads `loop.ts`'s own source text and asserts (1) there is
  EXACTLY ONE `tool.run(` call in the file, (2) the `tool.kind === "action"`
  branch appears in the source before it, (3) that branch always hits a
  `continue;` before the `.run(` call's position, and (4) the branch's own
  text contains no `.run(` substring at all. It also asserts
  `server/proposals.ts` is the only OTHER file with a `tool.run(` call, and
  that the call sits inside `approve`, not `create`/`reject`/`get`. This is
  a test that actively tries to find a path from a `tool_use` to `.run(`
  and documents, by failing to, that none exists.

## How a developer adds an action tool

Nothing beyond `dino.config.ts`:

```ts
import { defineTool } from "@dino/core/server";

export const adjustStockTool = defineTool({
  name: "adjust_stock",
  kind: "action",
  scopes: ["pantry"],
  description: "Adjust a pantry item's quantity by a signed delta.",
  input: z.object({ itemId: z.string(), delta: z.number() }),
  reversible: true,
  summarize: (input) => `Change ${lookupName(input.itemId)} by ${input.delta}`,
  run: async (input) => {
    const updated = adjustStock(input.itemId, input.delta);
    return updated
      ? { ok: true, detail: `now ${updated.qty} ${updated.unit}`, patches: [/* SurfacePatch[] for pushExternal */] }
      : { ok: false, detail: `no item "${input.itemId}"` };
  },
});

export const dino = createDino({
  // ...
  tools: [/* ...fetch tools..., */ adjustStockTool],
});
```

That's the whole seam. `defineTool` is the same identity helper for both
tool kinds (`TInput` infers off `input: z.ZodType<TInput>` either way — `I`
and `TInput` are never annotated by the developer). Everything downstream
— the composer loop offering it to the model, proposal creation, the
`POST /proposals/:id/{approve,reject}` routes, `ProposalCard` rendering,
`useDino().approve/reject` — is generic over `AnyTool` and needs no
per-tool wiring. `run` should return `ActionResult.patches` (a
`SurfacePatch[]`, `I` defaulted to `string` — see `contracts/tool.ts`'s doc
comment on why `ActionResult` isn't generic over the developer's intent
taxonomy) when the action changed something the surface shows; the host's
`approve(id)` pushes those through `pushExternal`, the SAME freeze queue
every other patch batch uses.

One deliberate addition beyond the letter of the design doc's bullet list:
`ActionProposal` carries `reversible: boolean` (copied from
`ActionTool.reversible` at creation), not just `{ id, actionName, params,
summary, status, proposedAt }`. `ProposalCard` is required to show
reversibility, and the client never sees `ActionTool` objects (tool
definitions, not just keys, stay server-side) — there is no other way for
it to know. Flagged here rather than silently widening a shape the design
doc enumerates explicitly.

## A scoped exception to the M1 boundary

`Docs/07-m1-boundary.md`'s sharpest sentence: "everything under
`@dino/core/server` is a pure function of its inputs; everything that
remembers anything lives in `DinoProvider`." M3 narrows that. `createDino`
now closes over one piece of server-side state: an in-memory
`ProposalStore` (`server/proposals.ts`), created once per `Dino<I>`
instance and mutated by `turn()` (via `composeLoop`'s `proposals.create`)
and by `proposals.approve`/`reject`. This is NOT the surface/session state
the boundary doc was about — it's deliberately narrow (one `Map<id,
ActionProposal>`, no session concept, no persistence — "a persistent
`ProposalStore`" is explicitly out of scope this milestone) — but it is
real mutable state surviving between calls to the SAME `Dino<I>` instance,
which `resolve`/`turn` alone never needed. Recorded here rather than
quietly treated as consistent with the M1 characterization. See
`Docs/07-m1-boundary.md`'s own M3 addendum for the fuller note.

## The three frozen shapes, as they stand (M3, 2026-10-01)

Each carries a `FROZEN (M3, 2026-10-01)` header comment at its definition;
each has an `expectTypeOf` snapshot test (`dino.types.test.ts`) that fails
`pnpm -r typecheck` the moment the shape drifts. A further change to any of
these needs an ADR (ADR 0008: "`DinoConfig`, `ComposeFrame` and `AnyTool`
freeze at M3, not before").

**`DinoConfig<I>`** (`packages/core/src/server/dino.ts`) — unchanged field-
for-field since the M2 snapshot; only `AnyTool`'s own definition (inside
`tools: readonly AnyTool[]`) widened.

```ts
interface DinoConfig<I extends string> {
  intents: IntentSet<I>;
  catalog: CatalogMeta<I>;
  models: { classifier: ModelConfig; composer: ModelConfig };
  tools: readonly AnyTool[];
  principles: DinoPrinciples;
  coldStart?: (ctx: ColdStartContext<I>) => Promise<SurfaceState<I> | null>;
}
```

**`AnyTool<TInput>`** (`packages/core/src/contracts/tool.ts`) — widened
from M1's `FetchTool<TInput>` alone to the full union this milestone
builds:

```ts
type AnyTool<TInput = unknown> = FetchTool<TInput> | ActionTool<TInput>;

interface ActionTool<TInput = unknown> {
  readonly name: string;
  readonly kind: "action";
  readonly scopes?: readonly string[];
  readonly description: string;
  readonly input: z.ZodType<TInput>;
  summarize(input: TInput): string;
  run(input: TInput, ctx: ToolContext): Promise<ActionResult>;
  readonly reversible?: boolean;
}
```

**`ComposeFrame<I>`** (`packages/core/src/server/composer/loop.ts`) —
gains the `"proposal"` kind and the `"prose"` kind's `proposals` field;
every other member is unchanged since M2:

```ts
type ComposeFrame<I extends string = string> =
  | { kind: "tool_call"; name: string; input: unknown }
  | { kind: "tool_result"; name: string; recordCount: number }
  | { kind: "tool_error"; name: string; error: string }
  | { kind: "skeleton"; patches: SurfacePatch<I>[] }
  | { kind: "proposal"; proposal: ActionProposal }
  | { kind: "prose"; blocks: ProseBlock[]; proposals: ActionProposal[] }
  | { kind: "patches"; patches: SurfacePatch<I>[] }
  | { kind: "failure"; reason: ComposeFailureReason; detail: string };
```

`TurnFrame<I>` (`packages/core/src/contracts/frame.ts`, isomorphic root)
mirrors this change (its own `"proposal"` kind, its own `"prose"` kind's
`proposals` field) for the same reason it already mirrors every other
`ComposeFrame` kind — `DinoClient.turn()` needs the shape to parse the
NDJSON stream — but `TurnFrame` itself is NOT on the M3 freeze list (only
`DinoConfig`, `ComposeFrame`, `AnyTool` are, per ADR 0008's own wording).
