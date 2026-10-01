import type { z } from "zod";
import { z as zod } from "zod";
import { sourceRefSchema, surfacePatchSchema } from "./surface";

/**
 * M0 holds only DataRecord — the unit of grounding that provenance points at.
 *
 * FetchTool / ActionTool / ActionProposal / ToolContext arrive with M1 and M3,
 * discovered by building the composer loop rather than specified here first.
 * Freeze late (ADR 0008). FetchTool/ToolContext/AnyTool below are M1's
 * addition, discovered while building the bounded composer tool loop
 * (`packages/core/src/server/composer/loop.ts`) — ActionTool/ActionProposal
 * are M3's addition (`Docs/06-runtime-design.md`, "The tools inversion";
 * `Docs/08-actions-and-freeze.md`).
 */

/**
 * What a fetch tool returns and what a citation resolves against. `sourceId` is
 * the producing tool's name; `kind` is the developer's own vocabulary.
 */
export const dataRecordSchema = zod.object({
  id: zod.string(),
  sourceId: zod.string(),
  kind: zod.string(),
  title: zod.string(),
  updatedAt: zod.string(),
  fields: zod.record(zod.string(), zod.unknown()),
  source: sourceRefSchema,
});
export type DataRecord = z.infer<typeof dataRecordSchema>;

/**
 * Passed to every tool `run` call. Empty for M1/M3 — a seam kept for a
 * future milestone that needs to carry an abort signal all the way through
 * a long-running action, the way `RenderContext` carries
 * `reportInteraction`/`emit` for a rendered component.
 */
export interface ToolContext {
  signal?: AbortSignal;
}

/**
 * A tool the composer's bounded loop may call to fetch grounding data. Its
 * `run` is wired directly to the model loop — unlike `ActionTool`, whose
 * `run` the composer loop must NEVER call (see the design's "tools
 * inversion": an action tool_use creates a proposal instead, and the only
 * caller of `ActionTool.run` is `dino.proposals.approve(id)`).
 * `scopes` feeds the resolver's scope pre-selection (union of every tool's
 * `scopes`), and narrows — never expands — which fetch tools are offered to
 * the composer for a given turn.
 */
export interface FetchTool<TInput = unknown> {
  readonly name: string;
  readonly kind: "fetch";
  readonly scopes: readonly string[];
  readonly description: string;
  readonly input: z.ZodType<TInput>;
  run(input: TInput, ctx: ToolContext): Promise<{ records: DataRecord[] }>;
}

/**
 * What `ActionTool.run` returns. A data contract — it crosses the
 * approve/reject HTTP boundary (`server/proposals.ts`'s `ApproveOutcome`),
 * so it is gated like `DataRecord`, not left a bare TS interface.
 *
 * `patches`, when present, are the `ExternalChange`-shaped
 * `SurfacePatch[]` the host should run through `pushExternal` after a
 * successful approve — e.g. `adjust_stock` reporting the pantry item's new
 * quantity so the surface reflects the write without a full refetch.
 * Deliberately NOT generic over the developer's intent taxonomy `I`
 * (`ActionTool`/`AnyTool` aren't either — `DinoConfig.tools` is
 * `readonly AnyTool[]`, not parameterized) — every `SurfacePatch<I>` is a
 * valid `SurfacePatch` (`I extends string`), so the caller
 * (`server/dino.ts`'s `turn()`/`proposals.approve`) widens going in, same
 * discipline `Docs/07-m1-boundary.md` already documents for the freeze
 * queue crossing the surface engine's non-generic boundary.
 */
export const actionResultSchema = zod.object({
  ok: zod.boolean(),
  detail: zod.string(),
  patches: zod.array(surfacePatchSchema).optional(),
});
export type ActionResult = z.infer<typeof actionResultSchema>;

export const actionProposalStatusSchema = zod.enum(["proposed", "approved", "rejected", "executed", "failed"]);
export type ActionProposalStatus = z.infer<typeof actionProposalStatusSchema>;

/**
 * A server-side record of one action `tool_use`, created the moment the
 * composer loop sees it — never created any other way. Rejected proposals
 * are RECORDED, not discarded: they are signal, same discipline
 * `feature/poc-implementation`'s `ActionSpec`/`ActionProposal` already
 * established (`git show feature/poc-implementation:src/contracts/action.ts`).
 */
export const actionProposalSchema = zod.object({
  id: zod.string(),
  actionName: zod.string(),
  params: zod.unknown(),
  /** Plain language a person can check at a glance: "Change Paprika by -1".
   *  If a summary needs a legend, the action is too compound. */
  summary: zod.string(),
  status: actionProposalStatusSchema,
  proposedAt: zod.string(),
  /** Carried from `ActionTool.reversible` at creation time
   *  (`server/proposals.ts`'s `create`) — a deliberate, minimal addition
   *  beyond the bare `{ id, actionName, params, summary, status,
   *  proposedAt }` shape: `ProposalCard` is required to show reversibility,
   *  and the client never sees `ActionTool` objects to look it up any other
   *  way (`Docs/06-runtime-design.md`'s "Keys never reach the browser" —
   *  tool definitions, not just keys, stay server-side). Not a secret;
   *  safe to serialize. */
  reversible: zod.boolean(),
});
export type ActionProposal = z.infer<typeof actionProposalSchema>;

/**
 * A tool the composer's bounded loop may OFFER to the model, but whose
 * `run` is never wired to it. A `tool_use` of an action tool creates an
 * `ActionProposal` in a server-side `ProposalStore`
 * (`packages/core/src/server/proposals.ts`) instead of calling `run` — the
 * ONLY caller of `ActionTool.run` anywhere in this package is
 * `dino.proposals.approve(id)`, reached only via an explicit
 * `POST /proposals/:id/approve`. Structural, not prompt discipline — see
 * `packages/core/src/server/composer/loop.ts` (the fetch/action branch) and
 * `Docs/08-actions-and-freeze.md` for the full argument.
 */
export interface ActionTool<TInput = unknown> {
  readonly name: string;
  readonly kind: "action";
  /** Optional, unlike `FetchTool.scopes` (required): an action tool that
   *  touches nothing resolver-scoped just never narrows the tool list for
   *  any scope. */
  readonly scopes?: readonly string[];
  readonly description: string;
  readonly input: z.ZodType<TInput>;
  /** Plain language a person checks at a glance — rendered verbatim by
   *  `ProposalCard`. If it needs a legend, the action is too compound. */
  summarize(input: TInput): string;
  run(input: TInput, ctx: ToolContext): Promise<ActionResult>;
  /** Shown on `ProposalCard` — informational only, not enforced anywhere
   *  structurally (nothing currently undoes an executed action). */
  readonly reversible?: boolean;
}

/**
 * FROZEN (M3, 2026-10-01) — see `Docs/06-runtime-design.md` and
 * `Docs/08-actions-and-freeze.md`. A further change to this union's shape
 * needs an ADR (ADR 0008: "`DinoConfig`, `ComposeFrame` and `AnyTool`
 * freeze at M3, not before").
 */
export type AnyTool<TInput = unknown> = FetchTool<TInput> | ActionTool<TInput>;

/**
 * The JSON shape `server/proposals.ts`'s `approve`/`reject` return, and
 * `POST /proposals/:id/{approve,reject}` serialize verbatim — lives here
 * (isomorphic root), not under `./server`, same reasoning `TurnFrame`
 * already documents (`Docs/07-m1-boundary.md`): `@dino/react`'s
 * `DinoClient` needs the SHAPE to parse the response, and that is data, not
 * a secret. Not part of the M3 freeze list (only `DinoConfig`,
 * `ComposeFrame`, `AnyTool` are) — kept here because it is the natural
 * extension of `ActionProposal`/`ActionResult`, which are.
 */
export const approveOutcomeSchema = zod.discriminatedUnion("ok", [
  zod.object({ ok: zod.literal(true), proposal: actionProposalSchema, result: actionResultSchema }),
  zod.object({
    ok: zod.literal(false),
    reason: zod.enum(["not_found", "already_decided", "run_failed"]),
    detail: zod.string(),
    proposal: actionProposalSchema.optional(),
  }),
]);
export type ApproveOutcome = z.infer<typeof approveOutcomeSchema>;

export const rejectOutcomeSchema = zod.discriminatedUnion("ok", [
  zod.object({ ok: zod.literal(true), proposal: actionProposalSchema }),
  zod.object({
    ok: zod.literal(false),
    reason: zod.enum(["not_found", "already_decided"]),
    detail: zod.string(),
  }),
]);
export type RejectOutcome = z.infer<typeof rejectOutcomeSchema>;
