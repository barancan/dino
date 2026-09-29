import type { ConnectionId } from "@/contracts/credentials";
import type { ComponentSpec } from "@/contracts/component";
import type { Mode } from "@/contracts/surface";
import type { ComposerProvider } from "@/contracts/provider";
import type { SystemOneCaller } from "@/resolver";
import { createAnthropicComposer } from "./anthropicComposer";
import { ComposerProviderError } from "./errors";

export interface ComposerRegistryDeps {
  apiKey: string;
  catalogFor: (mode: Mode) => readonly ComponentSpec[];
  tierOne?: { caller: SystemOneCaller; model: string };
}

/**
 * "Provider and model come from the store" (Agent F requirement 1) — never a
 * hardcoded pair. Mirrors `src/connections/providers/registry.ts`'s shape:
 * adding a provider means adding one branch here, not restructuring the
 * caller.
 *
 * `openai` is intentionally a typed failure, not an implementation — see
 * `Docs/composer-shell.md`, "What I could not do". `ai`/`@ai-sdk/openai`
 * are not installed in this worktree, and this vertical slice's scope is
 * MONITOR end to end on one working path; a second provider is exactly the
 * kind of thing ADR 0008 defers to the fan-out wave rather than speculating
 * on before this slice has even proven the boundary. `anthropicComposer.ts`
 * is real (`fetch`-based, no SDK needed) and is the shape a real OpenAI
 * implementation should mirror when it's built: same `ComposerProvider`
 * interface, same streaming-skeleton-then-validated-final pattern, swapping
 * `thinking` for `reasoning.effort` per `OPENAI_MODELS`'s notes in
 * `src/contracts/provider.ts`.
 */
export function createComposerProvider(id: ConnectionId, deps: ComposerRegistryDeps): ComposerProvider {
  if (id === "anthropic") {
    return createAnthropicComposer({ apiKey: deps.apiKey, catalogFor: deps.catalogFor, tierOne: deps.tierOne });
  }
  if (id === "openai") {
    return {
      id: "openai",
      async *compose() {
        throw new ComposerProviderError(
          "OpenAI composition is not implemented in this worktree — `ai`/`@ai-sdk/openai` are not installed and were not added (out of scope: 'install nothing'). " +
            "createAnthropicComposer (src/composer/anthropicComposer.ts) is the reference shape for a fetch-based implementation: same ComposerProvider interface, " +
            "same streaming-skeleton-then-validated-final pattern, leveled reasoning.effort instead of `thinking` per OPENAI_MODELS's notes in src/contracts/provider.ts.",
          "unreachable",
        );
      },
    };
  }
  throw new Error(`"${id}" is not a composer provider (only "anthropic" and "openai" carry models a composer can call)`);
}
