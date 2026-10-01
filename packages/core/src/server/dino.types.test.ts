import { expectTypeOf, it } from "vitest";
import type { z } from "zod";
import type { IntentSet } from "../contracts/intent";
import type { CatalogMeta } from "../catalog/catalogMeta";
import type { AnyTool, FetchTool, ActionTool, ActionProposal } from "../contracts/tool";
import type { Layout } from "../contracts/layout";
import type { EscalationThresholds } from "../runtime/confidenceGate";
import type { ThresholdConfig } from "../contracts/intent";
import type { SurfaceState, SurfacePatch } from "../contracts/surface";
import type { ProseBlock } from "../contracts/frame";
import type { DinoConfig, DinoPrinciples, ModelConfig, ColdStartContext } from "./dino";
import type { ComposeFrame, ComposeFailureReason } from "./composer/loop";

/**
 * A type-level SNAPSHOT of `DinoConfig`'s full shape, as of M2 — pinned so
 * M3's freeze (ADR 0008: "`DinoConfig`... freeze at M3, not before") has a
 * concrete baseline to diff against, not a re-derivation from scratch.
 * `expectTypeOf(...).toEqualTypeOf<...>()` has no runtime effect (both
 * sides are compile-time only) — it exists to fail `pnpm -r typecheck`
 * (`tsc --noEmit`, this package's `typecheck` script) the moment
 * `DinoConfig`'s shape drifts from what's written out here, same technique
 * `contracts/contracts.test.ts` already uses for `IntentSet<I>`'s `names`.
 *
 * This is deliberately the FULL developer-facing shape, field for field —
 * not `Pick<...>` or `Omit<...>` of some subset, so a change ANYWHERE in
 * the config a developer writes shows up as a diff here.
 */
it("DinoConfig<I> — type-level snapshot", () => {
  type Intent = "FIND" | "PLAN" | "RESTOCK";

  expectTypeOf<DinoConfig<Intent>>().toEqualTypeOf<{
    intents: IntentSet<Intent>;
    catalog: CatalogMeta<Intent>;
    models: {
      classifier: ModelConfig;
      composer: ModelConfig;
    };
    tools: readonly AnyTool[];
    principles: DinoPrinciples;
    coldStart?: ((ctx: ColdStartContext<Intent>) => Promise<SurfaceState<Intent> | null>) | undefined;
  }>();

  expectTypeOf<ModelConfig>().toEqualTypeOf<{
    provider: "typesafe" | "anthropic";
    apiKey: string;
    model: string;
    fetch?: typeof fetch | undefined;
  }>();

  expectTypeOf<DinoPrinciples>().toEqualTypeOf<{
    voice: string;
    layout: Layout;
    escalation: EscalationThresholds;
    density?: "comfortable" | "compact" | undefined;
    thresholds?: ThresholdConfig | undefined;
  }>();

  expectTypeOf<ColdStartContext<Intent>>().toEqualTypeOf<{
    tools: readonly AnyTool[];
    catalog: CatalogMeta<Intent>;
  }>();

  // `I` is inferred, never annotated (`Docs/06-runtime-design.md`) — a
  // `defineIntents({...})` call feeding straight into `createDino` must
  // still land on the exact same `DinoConfig<"FIND"|"PLAN"|"RESTOCK">`
  // shape with zero explicit type arguments anywhere in the call.
  type InferredFromZod<T extends z.ZodType> = DinoConfig<z.infer<T> & string>;
  expectTypeOf<InferredFromZod<z.ZodEnum<{ FIND: "FIND"; PLAN: "PLAN"; RESTOCK: "RESTOCK" }>>>().toEqualTypeOf<DinoConfig<Intent>>();
});

/**
 * `ComposeFrame<I>` — type-level snapshot, frozen at M3 (ADR 0008; see this
 * file's own header comment above and `ComposeFrame`'s own `FROZEN`
 * comment in `./composer/loop.ts`). The `"proposal"` kind and the
 * `"prose"` kind's `proposals` field are M3's additions — everything else
 * is unchanged since M2.
 */
it("ComposeFrame<I> — type-level snapshot", () => {
  type Intent = "FIND" | "PLAN" | "RESTOCK";

  expectTypeOf<ComposeFrame<Intent>>().toEqualTypeOf<
    | { kind: "tool_call"; name: string; input: unknown }
    | { kind: "tool_result"; name: string; recordCount: number }
    | { kind: "tool_error"; name: string; error: string }
    | { kind: "skeleton"; patches: SurfacePatch<Intent>[] }
    | { kind: "proposal"; proposal: ActionProposal }
    | { kind: "prose"; blocks: ProseBlock[]; proposals: ActionProposal[] }
    | { kind: "patches"; patches: SurfacePatch<Intent>[] }
    | { kind: "failure"; reason: ComposeFailureReason; detail: string }
  >();
});

/**
 * `AnyTool<TInput>` — type-level snapshot, frozen at M3 (ADR 0008; see
 * `AnyTool`'s own `FROZEN` comment in `../contracts/tool.ts`). M1 defined
 * it as `FetchTool<TInput>` alone; M3 widens it to the full union this
 * milestone builds — `FetchTool<TInput> | ActionTool<TInput>`, with no
 * other member ever added without an ADR.
 */
it("AnyTool<TInput> — type-level snapshot", () => {
  interface SampleInput {
    query: string;
  }
  expectTypeOf<AnyTool<SampleInput>>().toEqualTypeOf<FetchTool<SampleInput> | ActionTool<SampleInput>>();

  expectTypeOf<ActionTool<SampleInput>>().toEqualTypeOf<{
    readonly name: string;
    readonly kind: "action";
    readonly scopes?: readonly string[] | undefined;
    readonly description: string;
    readonly input: z.ZodType<SampleInput>;
    summarize(input: SampleInput): string;
    run(input: SampleInput, ctx: import("../contracts/tool").ToolContext): Promise<import("../contracts/tool").ActionResult>;
    readonly reversible?: boolean | undefined;
  }>();
});
