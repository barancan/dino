import { z } from "zod";
import type { CatalogMeta } from "../catalog/catalogMeta";
import { createCatalogValidator } from "../catalog/catalogMeta";
import { ndjsonStream } from "../runtime/ndjson";
import { gate, DEFAULT_ESCALATION, type EscalationThresholds } from "../runtime/confidenceGate";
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
  type Rung,
} from "../contracts";
import type { SurfaceState } from "../contracts/surface";
import type { Layout } from "../contracts/layout";
import type { AnyTool, ActionProposal, ApproveOutcome, RejectOutcome } from "../contracts/tool";
import type { PatchValidator } from "../contracts/component";
import { createJevCaller, resolveIntent, NO_SCOPE, DEFAULT_THRESHOLDS, type ThresholdConfig } from "./resolver";
import { composeLoop } from "./composer/loop";
import { ANTHROPIC_MODELS } from "./models";
import { createProposalStore } from "./proposals";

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
   *  use; this is how the integration tests drive a real
   *  `@anthropic-ai/sdk` client and a real `TypeSafeClient` against a fake
   *  HTTP transport instead of a hand-rolled mock of either SDK. */
  fetch?: typeof fetch;
}

/**
 * M2: `layout` and `escalation` are now REAL, required config — this is
 * `DinoConfig`'s shape as of the milestone that's supposed to freeze it at
 * M3 (ADR 0008; see `dino.types.test.ts`'s `expectTypeOf` pin). `layout` was
 * optional placeholder in M1 ("M1 supports exactly one region"); M2 builds
 * the declared-region enforcement the design calls for, so there is no
 * longer a sensible default to fall back to silently — a developer who
 * wants ONE region still declares it explicitly (`{ regions: { main: {
 * kind: "stack" } }, default: "main" }`), same discipline as `intents`
 * never having an implicit default.
 */
export interface DinoPrinciples {
  voice: string;
  layout: Layout;
  /** The three-rung gate's policy — `takeoverMinConfidence` gates `"take"`
   *  (apply immediately), `offerMinConfidence` gates `"offer"` (render,
   *  don't apply, until the user accepts). Below `offerMinConfidence` the
   *  turn stays on rung `text` regardless of the classified rung —
   *  confidence can only suppress, never promote
   *  (`Docs/06-runtime-design.md`, "The three-rung gate, wired"). */
  escalation: EscalationThresholds;
  /** Accepted, not yet enforced anywhere — the seam from the design's
   *  "developer's first 30 lines" example is kept in the config shape;
   *  nothing is built behind it this milestone (out of scope, same
   *  "declared but inert" treatment M1 gave `layout`/`thresholds`). */
  density?: "comfortable" | "compact";
  thresholds?: ThresholdConfig;
}

/** Passed to `DinoConfig.coldStart` — deliberately narrow: just enough to
 *  call a fetch tool directly and consult the catalog. NOT a `Dino<I>`
 *  instance (that would be circular — cold start runs as PART of building
 *  one) and never a model/classifier caller, so "deterministic, no model,
 *  no classifier call" is true by construction, not by discipline. */
export interface ColdStartContext<I extends string> {
  tools: readonly AnyTool[];
  catalog: CatalogMeta<I>;
}

/**
 * FROZEN (M3, 2026-10-01) — see `Docs/06-runtime-design.md` and
 * `Docs/08-actions-and-freeze.md`. A further change to this shape needs an
 * ADR (ADR 0008: "`DinoConfig`, `ComposeFrame` and `AnyTool` freeze at M3,
 * not before"). `tools: readonly AnyTool[]` now admits `ActionTool`s — that
 * widened on `AnyTool`'s own side, not here; this interface's own fields
 * are unchanged since M2's snapshot (`dino.types.test.ts`).
 */
export interface DinoConfig<I extends string> {
  intents: IntentSet<I>;
  catalog: CatalogMeta<I>;
  models: {
    classifier: ModelConfig;
    composer: ModelConfig;
  };
  tools: readonly AnyTool[];
  principles: DinoPrinciples;
  /** Deterministic, no model, no classifier call — the riskiest screen in
   *  an ambient product (the very first thing shown, before any user
   *  input) gets no inference in its path at all. Absent means
   *  `dino.coldStart()` resolves `null`; the host supplies its own initial
   *  `SurfaceState` in that case (`Docs/06-runtime-design.md`, "Cold
   *  start"). */
  coldStart?: (ctx: ColdStartContext<I>) => Promise<SurfaceState<I> | null>;
}

export interface HealthStatus {
  classifier: { provider: string; configured: boolean };
  composer: { provider: string; configured: boolean };
}

export interface Dino<I extends string> {
  resolve(event: InputEvent, state: SurfaceState<I> | null, recent: readonly I[]): Promise<ResolveOutcome<I>>;
  /** One turn: resolve -> the confidence gate -> scope pre-selection -> the
   *  bounded composer tool loop, as one stream. What `DinoProvider` calls. */
  turn(event: InputEvent, state: SurfaceState<I> | null, recent: readonly I[]): AsyncGenerator<TurnFrame<I>>;
  /** Deterministic, no model, no classifier call — see `DinoConfig.coldStart`. */
  coldStart(): Promise<SurfaceState<I> | null>;
  /** M3: `approve` is the ONLY caller of `ActionTool.run` anywhere in this
   *  package — reached only here, or by `POST /proposals/:id/approve`
   *  (`handlers`, below). `reject` runs nothing; rejected proposals are
   *  recorded, not discarded. Not generic over `I` — `ActionProposal` isn't
   *  (`Docs/08-actions-and-freeze.md`). */
  proposals: {
    approve(id: string): Promise<ApproveOutcome>;
    reject(id: string): RejectOutcome;
    get(id: string): ActionProposal | undefined;
  };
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

  // Declared-region enforcement (M2, `Docs/06-runtime-design.md`, "Fixing
  // the four smells"): fail at boot, not at first request, same as every
  // other check above.
  const regionNames = Object.keys(config.principles.layout.regions);
  if (regionNames.length === 0) {
    throw new Error("createDino: principles.layout.regions must declare at least one region");
  }
  if (!regionNames.includes(config.principles.layout.default)) {
    throw new Error(
      `createDino: principles.layout.default "${config.principles.layout.default}" is not a declared region (${regionNames.join(", ")})`,
    );
  }
  const catalogTypes = new Set(config.catalog.list().map((m) => m.type));
  for (const [name, region] of Object.entries(config.principles.layout.regions)) {
    for (const type of region.allow ?? []) {
      if (!catalogTypes.has(type)) {
        throw new Error(`createDino: region "${name}" allows type "${type}", which is not in the catalog`);
      }
    }
  }
  // "Every catalog slot" — a ComponentMeta.slot that names a region this
  // layout never declared.
  for (const meta of config.catalog.list()) {
    if (meta.slot !== undefined && !regionNames.includes(meta.slot)) {
      throw new Error(
        `createDino: catalog entry "${meta.type}" declares slot "${meta.slot}", which is not a declared region (${regionNames.join(", ")})`,
      );
    }
  }
  const cardTargets = regionNames.filter((n) => config.principles.layout.regions[n]!.cardTarget);
  if (cardTargets.length > 1) {
    throw new Error(`createDino: more than one region declares cardTarget: true (${cardTargets.join(", ")}) — ambiguous, a "card" turn needs exactly one`);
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

  const layout = config.principles.layout;
  const validator = createCatalogValidator(config.catalog, layout);
  const schemas = {
    state: surfaceStateSchemaFor(config.intents.schema),
    patch: surfacePatchSchemaFor(config.intents.schema),
  };
  const thresholds = config.principles.thresholds ?? DEFAULT_THRESHOLDS;
  const escalation = config.principles.escalation ?? DEFAULT_ESCALATION;
  // M3: one store per `Dino<I>` instance, in-memory (the milestone's
  // explicit scope — "a persistent ProposalStore" is deferred). `turn()`'s
  // composer loop only ever calls `.create`; `.approve`/`.reject`/`.get`
  // are reached through `proposals` below and the HTTP handlers.
  const proposalStore = createProposalStore(config.tools);

  async function resolve(event: InputEvent, state: SurfaceState<I> | null, recent: readonly I[]): Promise<ResolveOutcome<I>> {
    return resolveIntent(event, state, recent, {
      intents: config.intents,
      tools: config.tools,
      apiKey: config.models.classifier.apiKey,
      model: config.models.classifier.model,
      thresholds,
      rungExamples: config.principles.escalation.examples,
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

    // The three-rung gate: `principles.escalation` decides take/offer/text
    // from `rung.confidence`. Confidence can only suppress a classified
    // card/takeover DOWN to text, never promote text up.
    const gated = gate(outcome, escalation);
    const primary = gated.kind === "result" ? gated.result.primary : "text";
    const effectiveRung: Rung = primary === "text" ? "text" : outcome.rung.choice;

    // Scope pre-selection: a confident scope narrows the tool list (fetch
    // AND action tools alike); a hesitant one narrows nothing
    // (Docs/06-runtime-design.md). `ActionTool.scopes` is optional, unlike
    // `FetchTool.scopes` — an undeclared-scope action tool only survives a
    // confident narrow when nothing else does either.
    const confidentScope = outcome.scope.confidence >= thresholds.scope.confidence && outcome.scope.choice !== NO_SCOPE;
    const narrowed = confidentScope ? config.tools.filter((t) => (t.scopes ?? []).includes(outcome.scope.choice)) : [];
    const toolsForTurn = narrowed.length > 0 ? narrowed : config.tools;

    for await (const frame of composeLoop<I>({
      intent: outcome,
      rung: effectiveRung,
      state,
      catalog: config.catalog,
      intentSchema: config.intents.schema,
      principles: { voice: config.principles.voice },
      layout,
      tools: toolsForTurn,
      proposals: proposalStore,
      apiKey: config.models.composer.apiKey,
      model: config.models.composer.model,
      fetchImpl: config.models.composer.fetch,
    })) {
      // Confidence in the OFFER band: the same patches, rendered as an
      // offered view (apply/dismiss) instead of applied outright — never a
      // different compose, just a different terminal frame kind.
      if (frame.kind === "patches" && primary === "offer") {
        yield { kind: "offer", patches: frame.patches };
      } else {
        yield frame;
      }
    }
  }

  async function coldStart(): Promise<SurfaceState<I> | null> {
    if (!config.coldStart) return null;
    return config.coldStart({ tools: config.tools, catalog: config.catalog });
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
    if (req.method === "GET" && url.pathname.endsWith("/cold-start")) {
      const state = await coldStart();
      return Response.json(state, { status: 200 });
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

    // M3: proposal routes. Never a 500 for an unknown id — a typed failure
    // body with a 404/409, same "failures are values" discipline as every
    // TurnFrame failure (Docs/decisions/0002-jev-direct.md).
    const approveMatch = req.method === "POST" && url.pathname.match(/\/proposals\/([^/]+)\/approve$/);
    if (approveMatch) {
      const id = decodeURIComponent(approveMatch[1]!);
      const outcome = await proposalStore.approve(id);
      return Response.json(outcome, { status: outcome.ok ? 200 : outcome.reason === "not_found" ? 404 : 409 });
    }
    const rejectMatch = req.method === "POST" && url.pathname.match(/\/proposals\/([^/]+)\/reject$/);
    if (rejectMatch) {
      const id = decodeURIComponent(rejectMatch[1]!);
      const outcome = proposalStore.reject(id);
      return Response.json(outcome, { status: outcome.ok ? 200 : outcome.reason === "not_found" ? 404 : 409 });
    }
    const getMatch = req.method === "GET" && url.pathname.match(/\/proposals\/([^/]+)$/);
    if (getMatch) {
      const id = decodeURIComponent(getMatch[1]!);
      const proposal = proposalStore.get(id);
      if (!proposal) {
        return Response.json({ ok: false, reason: "not_found", detail: `no proposal with id "${id}"` }, { status: 404 });
      }
      return Response.json({ ok: true, proposal }, { status: 200 });
    }

    return Response.json({ error: "not found" }, { status: 404 });
  }

  return {
    resolve,
    turn,
    coldStart,
    proposals: { approve: proposalStore.approve, reject: proposalStore.reject, get: proposalStore.get },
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
