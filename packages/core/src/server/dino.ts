import { z } from "zod";
import type { CatalogMeta } from "../catalog/catalogMeta";
import { createCatalogValidator } from "../catalog/catalogMeta";
import { ndjsonStream } from "../runtime/ndjson";
import {
  inputEventSchema,
  isIntentFailure,
  surfacePatchSchemaFor,
  surfaceStateSchemaFor,
  type IntentSet,
  type InputEvent,
  type ResolveOutcome,
  type TurnFrame,
  type TurnFailureReason,
} from "../contracts";
import type { SurfaceState } from "../contracts/surface";
import type { AnyTool } from "../contracts/tool";
import type { PatchValidator } from "../contracts/component";
import { createJevCaller, resolveIntent, NO_SCOPE, DEFAULT_THRESHOLDS, type ThresholdConfig } from "./resolver";
import { composeLoop } from "./composer/loop";
import { ANTHROPIC_MODELS } from "./models";

export type { TurnFrame, TurnFailureReason };

export interface ModelConfig {
  provider: "typesafe" | "anthropic";
  /** A library's host owns its keys (ADR 0009) — never read from
   *  `process.env` by this package itself. Empty/missing is a valid,
   *  runtime `not_configured` state, not a boot error. */
  apiKey: string;
  model: string;
  /** Test/interception seam — mirrors `createJevCaller`'s own
   *  `options.fetch` and `DinoClient`'s `fetch?`. Never required for normal
   *  use; this is how the M1 integration test drives a real
   *  `@anthropic-ai/sdk` client and a real `TypeSafeClient` against a fake
   *  HTTP transport instead of a hand-rolled mock of either SDK. */
  fetch?: typeof fetch;
}

export interface DinoPrinciples {
  voice: string;
  /** M1 supports exactly one region ("main" by convention if omitted) —
   *  declared multi-region layout and `allow` enforcement are M2 scope
   *  (`Docs/06-runtime-design.md` milestone table). The field exists now so
   *  the seam is in the config shape from the start. */
  layout?: { regions: Record<string, { kind: string; allow?: readonly string[] }> };
  thresholds?: ThresholdConfig;
}

export interface DinoConfig<I extends string> {
  intents: IntentSet<I>;
  catalog: CatalogMeta<I>;
  models: {
    classifier: ModelConfig;
    composer: ModelConfig;
  };
  tools: readonly AnyTool[];
  principles: DinoPrinciples;
}

export interface HealthStatus {
  classifier: { provider: string; configured: boolean };
  composer: { provider: string; configured: boolean };
}

export interface Dino<I extends string> {
  resolve(event: InputEvent, state: SurfaceState<I> | null, recent: readonly I[]): Promise<ResolveOutcome<I>>;
  /** One turn: resolve -> scope pre-selection -> the bounded composer tool
   *  loop, as one stream. What `DinoProvider` calls. */
  turn(event: InputEvent, state: SurfaceState<I> | null, recent: readonly I[]): AsyncGenerator<TurnFrame<I>>;
  /** Deferred to M2 (`Docs/06-runtime-design.md` milestone table) — the
   *  seam is kept (the field exists, typed), nothing is built behind it. */
  coldStart(): Promise<SurfaceState<I> | null>;
  intents: IntentSet<I>;
  catalog: CatalogMeta<I>;
  validator: PatchValidator;
  schemas: { state: ReturnType<typeof surfaceStateSchemaFor<I>>; patch: ReturnType<typeof surfacePatchSchemaFor<I>> };
  health(): HealthStatus;
  handlers: {
    fetch(req: Request): Promise<Response>;
    next(): { GET: (req: Request) => Promise<Response>; POST: (req: Request) => Promise<Response> };
  };
}

function validateConfig<I extends string>(config: DinoConfig<I>): void {
  const seen = new Set<string>();
  for (const tool of config.tools) {
    if (seen.has(tool.name)) throw new Error(`createDino: duplicate tool name "${tool.name}"`);
    seen.add(tool.name);
  }

  for (const meta of config.catalog.list()) {
    for (const mode of meta.modes) {
      if (!config.intents.names.includes(mode)) {
        throw new Error(`createDino: catalog entry "${meta.type}" declares modes ["${mode}"], which is not one of intents.names (${config.intents.names.join(", ")})`);
      }
    }
  }

  if (!ANTHROPIC_MODELS.some((m) => m.id === config.models.composer.model)) {
    throw new Error(
      `createDino: "${config.models.composer.model}" is not in the Anthropic model allowlist (${ANTHROPIC_MODELS.map((m) => m.id).join(", ")})`,
    );
  }

  // Declared-region `slot`/`allow` enforcement is M2 scope; this only
  // checks that a developer-declared region set, if present, isn't
  // nonsensical (empty) — the same "fail at boot" discipline as the checks
  // above, without building the enforcement machinery itself yet.
  if (config.principles.layout && Object.keys(config.principles.layout.regions).length === 0) {
    throw new Error("createDino: principles.layout.regions must declare at least one region");
  }
}

const turnRequestSchema = <I extends string>(intents: IntentSet<I>) =>
  z.object({
    event: inputEventSchema,
    state: surfaceStateSchemaFor(intents.schema).nullable(),
    recentIntents: z.array(intents.schema).default([]),
  });

export function createDino<I extends string>(config: DinoConfig<I>): Dino<I> {
  validateConfig(config);

  const regions = config.principles.layout ? Object.keys(config.principles.layout.regions) : ["main"];
  const validator = createCatalogValidator(config.catalog);
  const schemas = {
    state: surfaceStateSchemaFor(config.intents.schema),
    patch: surfacePatchSchemaFor(config.intents.schema),
  };
  const thresholds = config.principles.thresholds ?? DEFAULT_THRESHOLDS;

  async function resolve(event: InputEvent, state: SurfaceState<I> | null, recent: readonly I[]): Promise<ResolveOutcome<I>> {
    return resolveIntent(event, state, recent, {
      intents: config.intents,
      tools: config.tools,
      apiKey: config.models.classifier.apiKey,
      model: config.models.classifier.model,
      thresholds,
      caller: config.models.classifier.fetch
        ? createJevCaller(config.models.classifier.apiKey, { fetch: config.models.classifier.fetch })
        : undefined,
    });
  }

  async function* turn(event: InputEvent, state: SurfaceState<I> | null, recent: readonly I[]): AsyncGenerator<TurnFrame<I>> {
    const outcome = await resolve(event, state, recent);
    yield { kind: "resolve", outcome };
    if (isIntentFailure(outcome)) {
      yield { kind: "failure", reason: outcome.reason, detail: outcome.detail ?? "classification failed" };
      return;
    }

    // Scope pre-selection: a confident scope narrows the fetch-tool list; a
    // hesitant one narrows nothing (Docs/06-runtime-design.md).
    const confidentScope = outcome.scope.confidence >= thresholds.scope.confidence && outcome.scope.choice !== NO_SCOPE;
    const narrowed = confidentScope ? config.tools.filter((t) => t.scopes.includes(outcome.scope.choice)) : [];
    const toolsForTurn = narrowed.length > 0 ? narrowed : config.tools;

    for await (const frame of composeLoop<I>({
      intent: outcome,
      state,
      catalog: config.catalog,
      intentSchema: config.intents.schema,
      principles: { voice: config.principles.voice },
      regions,
      tools: toolsForTurn,
      apiKey: config.models.composer.apiKey,
      model: config.models.composer.model,
      fetchImpl: config.models.composer.fetch,
    })) {
      yield frame;
    }
  }

  async function coldStart(): Promise<SurfaceState<I> | null> {
    // Deferred to M2 — deterministic cold start needs `principles`-driven
    // layout this milestone doesn't build. The seam exists; nothing is
    // built behind it (Docs/06-runtime-design.md milestone table).
    return null;
  }

  function health(): HealthStatus {
    return {
      classifier: { provider: config.models.classifier.provider, configured: config.models.classifier.apiKey.trim() !== "" },
      composer: { provider: config.models.composer.provider, configured: config.models.composer.apiKey.trim() !== "" },
    };
  }

  async function fetchHandler(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === "GET" && url.pathname.endsWith("/health")) {
      return Response.json(health(), { status: 200 });
    }
    if (req.method === "POST" && url.pathname.endsWith("/turn")) {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return Response.json({ error: "request body must be JSON" }, { status: 400 });
      }
      const parsed = turnRequestSchema(config.intents).safeParse(body);
      if (!parsed.success) {
        return Response.json({ error: "invalid request", issues: parsed.error.issues }, { status: 400 });
      }
      const { event, state, recentIntents } = parsed.data;
      const stream = ndjsonStream(turn(event, state as SurfaceState<I> | null, recentIntents));
      return new Response(stream, { status: 200, headers: { "content-type": "application/x-ndjson" } });
    }
    return Response.json({ error: "not found" }, { status: 404 });
  }

  return {
    resolve,
    turn,
    coldStart,
    intents: config.intents,
    catalog: config.catalog,
    validator,
    schemas,
    health,
    handlers: {
      fetch: fetchHandler,
      next: () => ({ GET: fetchHandler, POST: fetchHandler }),
    },
  };
}
