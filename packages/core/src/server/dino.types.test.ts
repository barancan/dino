import { expectTypeOf, it } from "vitest";
import type { z } from "zod";
import type { IntentSet } from "../contracts/intent";
import type { CatalogMeta } from "../catalog/catalogMeta";
import type { AnyTool } from "../contracts/tool";
import type { Layout } from "../contracts/layout";
import type { EscalationThresholds } from "../runtime/confidenceGate";
import type { ThresholdConfig } from "../contracts/intent";
import type { SurfaceState } from "../contracts/surface";
import type { DinoConfig, DinoPrinciples, ModelConfig, ColdStartContext } from "./dino";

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
