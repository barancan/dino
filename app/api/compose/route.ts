import { z } from "zod";
import { intentResultSchema } from "@/contracts/intent";
import { surfaceStateSchema } from "@/contracts/surface";
import type { Mode } from "@/contracts/surface";
import type { ComposeOutcome } from "@/contracts/provider";
import type { DataRecord } from "@/contracts/pack";
import { credentialStore } from "@/connections";
import { resolveModelVersion, createJevCaller } from "@/resolver";
import { createCatalogValidator, createComposerProvider, ComposerProviderError, composeFrameLine } from "@/composer";
import { catalogMeta } from "@/ui/catalogMeta";
import { NO_SCOPE } from "@/resolver/scope";
import { getDocsAdapter, getLinearAdapter } from "../packs/_lib/store";

/**
 * Settings-form primitives (`SecretField`, `ConnectionRow`, `FolderPicker`,
 * `ModelPicker`) declare `modes: [ALL SIX]` in the real catalog — correct in
 * the sense that a settings field has no natural "mode," wrong in the sense
 * that it would let the composer's Tier 1 retrieval genuinely select
 * `SecretField` for a MONITOR canvas. Excluded here, by name, rather than
 * silently included — see Docs/composer-shell.md, "The settings-primitive
 * mode gap". `catalogMeta.forMode` itself stays faithful to the real
 * catalog (parity with `@/ui/catalog`'s `forMode` is exactly what
 * `src/ui/catalogMeta.test.ts` checks); this filter is a composer POLICY
 * decision layered on top, not a change to what the catalog reports.
 */
const NOT_COMPOSABLE = new Set(["SecretField", "ConnectionRow", "FolderPicker", "ModelPicker"]);
function composableCatalogFor(mode: Mode) {
  return catalogMeta.forMode(mode).filter((spec) => !NOT_COMPOSABLE.has(spec.type));
}
/** Same exclusion, applied to `get()` — so a hallucinated `addComponent`
 *  naming e.g. "SecretField" fails prop validation (unknown type) exactly
 *  as it would if the type genuinely didn't exist, not just "wasn't
 *  offered in the prompt." Defense in depth: the prompt not naming it is a
 *  suggestion, this is the gate. */
const composableValidatorCatalog = {
  get(type: string) {
    return NOT_COMPOSABLE.has(type) ? undefined : catalogMeta.get(type);
  },
};

/**
 * `POST /api/compose` — the composer's only HTTP entry point (Agent F, built
 * as part of the MONITOR vertical slice, ADR 0008).
 *
 * Unlike `/api/resolve`, `ComposeOutcome` (src/contracts/provider.ts) has no
 * failure variant — it is a generation-layer type, not a degradation one.
 * "Provider not configured" or "provider unreachable" are HTTP/route-layer
 * concerns this route owns, exactly as `/api/resolve` owns
 * `IntentFailure{reason:"not_configured"}` for Jev. See Docs/composer-shell.md,
 * "Where composer failure actually lives", for why that split landed here
 * rather than by widening the frozen contract.
 *
 * Every well-formed request streams newline-delimited JSON frames of
 * `ComposeFrame` (`src/composer/frame.ts`), status 200 throughout — the frame itself
 * carries success/failure, the same "failure is a value" discipline
 * `/api/resolve` uses, extended to a streaming body where the HTTP status
 * line is committed before the outcome is known. A frame with
 * `ok:false` is always the LAST frame; the shell stops reading after it.
 * A `kind:"patches"` frame before the last is a progressive SKELETON PREVIEW
 * (Agent F requirement 8) — only the final `ok:true` frame's patches are
 * authoritative and should be committed to history; see
 * `src/composer/anthropicComposer.ts`'s doc comment and
 * `Docs/composer-shell.md`.
 *
 * This route deliberately does NOT import `@/ui`'s real `catalog` (the one
 * `Shell.tsx`/`SurfaceRenderer.tsx` use client-side). Every Tier 1 primitive
 * FILE is `"use client"` — `Prose.tsx`, `RecordList.tsx`, etc. — and loading
 * that module tree from a Route Handler breaks under Turbopack, verified in
 * both `next build` and `next dev` (Docs/composer-shell.md, "A contract
 * that fought us", has the original repro). The fix is `@/ui/catalogMeta`:
 * each primitive is split into `X.meta.ts` (the props schema, description,
 * modes, manipulations — pure data, no `"use client"`, safe here) and
 * `X.tsx` (the React component + `export const xSpec = {...xMeta, render}`
 * for the client side). `catalogMeta.ts` aggregates every `.meta.ts`;
 * `catalog.ts` aggregates every `.tsx`'s full spec — both derive from the
 * SAME `xMeta` objects, so there is one source, not two. This used to be
 * `src/composer/monitorCatalogMeta.ts`, a hand-mirrored six-entry catalog
 * with its own drift-check test; deleted now that the split makes drift
 * structurally impossible. Full account in Docs/composer-shell.md.
 */

const requestSchema = z.object({
  intent: intentResultSchema,
  state: surfaceStateSchema.nullable(),
});

async function fetchRecordsForScope(scope: string): Promise<DataRecord[]> {
  const packs = scope === NO_SCOPE ? ["linear", "docs"] : [scope];
  const results: DataRecord[] = [];
  for (const pack of packs) {
    try {
      const adapter = pack === "linear" ? getLinearAdapter() : pack === "docs" ? getDocsAdapter() : null;
      if (!adapter) continue;
      const records = await adapter.fetch({ limit: 25 });
      results.push(...records);
    } catch {
      // A pack failing to fetch degrades the record set, not the whole
      // compose call — the composer works with whatever it has. The pack's
      // own routes (`/api/packs/:pack`) are where a broken integration
      // surfaces loudly, per that package's own "failures surface" contract.
    }
  }
  return results;
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "request body must be JSON" }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "invalid request", issues: parsed.error.issues }, { status: 400 });
  }
  const { intent, state } = parsed.data;

  if (intent.mode.choice !== "MONITOR") {
    return new Response(
      composeFrameLine({
        ok: false,
        reason: "unsupported_mode",
        detail: `Only MONITOR is wired in this vertical slice (Docs/decisions/0008-vertical-slice-before-fan-out.md). Got "${intent.mode.choice}".`,
      }),
      { status: 200, headers: { "content-type": "application/x-ndjson" } },
    );
  }

  const [anthropicStatus, openaiStatus, typesafeStatus] = await Promise.all([
    credentialStore.status("anthropic"),
    credentialStore.status("openai"),
    credentialStore.status("typesafe"),
  ]);

  // Provider selection never changes by itself (ADR 0002/0005): whichever of
  // anthropic/openai the user actually configured is used, in that
  // preference order, and neither is silently substituted for the other —
  // there is no "try anthropic, fall back to openai" here.
  const providerStatus = anthropicStatus.configured ? anthropicStatus : openaiStatus.configured ? openaiStatus : null;
  if (!providerStatus) {
    return new Response(
      composeFrameLine({
        ok: false,
        reason: "not_configured",
        detail: "Neither Anthropic nor OpenAI has a key configured. Add one in Settings before composing.",
      }),
      { status: 200, headers: { "content-type": "application/x-ndjson" } },
    );
  }

  const apiKey = await credentialStore.readSecret(providerStatus.id);
  if (!apiKey) {
    return new Response(
      composeFrameLine({ ok: false, reason: "not_configured", detail: `"${providerStatus.id}" reports configured but has no secret.` }),
      { status: 200, headers: { "content-type": "application/x-ndjson" } },
    );
  }
  const model = typeof providerStatus.settings.model === "string" ? providerStatus.settings.model : undefined;
  if (!model) {
    return new Response(
      composeFrameLine({ ok: false, reason: "not_configured", detail: `"${providerStatus.id}" has no model selected in Settings.` }),
      { status: 200, headers: { "content-type": "application/x-ndjson" } },
    );
  }

  const validator = createCatalogValidator(composableValidatorCatalog);

  let records: DataRecord[] = [];
  try {
    records = await fetchRecordsForScope(intent.scope.choice);
  } catch {
    records = [];
  }

  const typesafeSecret = typesafeStatus.configured ? await credentialStore.readSecret("typesafe") : null;
  const tierOneDeps = typesafeSecret
    ? { caller: createJevCaller(typesafeSecret), model: resolveModelVersion(typesafeStatus.settings) }
    : undefined;

  const composer = createComposerProvider(providerStatus.id, {
    apiKey,
    catalogFor: composableCatalogFor,
    tierOne: tierOneDeps,
  });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      try {
        let last: ComposeOutcome | null = null;
        for await (const outcome of composer.compose({ intent, state, records, validator, model })) {
          last = outcome;
          controller.enqueue(encoder.encode(composeFrameLine({ ok: true, outcome, final: false })));
        }
        if (last) {
          controller.enqueue(encoder.encode(composeFrameLine({ ok: true, outcome: last, final: true })));
        }
      } catch (err) {
        // Every failure mode this generator can throw — unreachable, a bad
        // HTTP status, a malformed or missing tool call, a schema-invalid
        // patch — collapses to one route-level reason. The specific cause
        // is never lost, just moved into `detail`: `ComposerProviderError`
        // already carries a message naming exactly which of those it was
        // (see src/composer/errors.ts), and that message is what actually
        // reaches the degraded-state UI, not this coarser tag.
        const detail = err instanceof ComposerProviderError || err instanceof Error ? err.message : String(err);
        controller.enqueue(encoder.encode(composeFrameLine({ ok: false, reason: "provider_unreachable", detail })));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, { status: 200, headers: { "content-type": "application/x-ndjson" } });
}
