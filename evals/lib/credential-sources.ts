import type { CredentialStore } from "@/contracts/credentials";
import { createFixtureCredentialStore } from "@/resolver/credential-store.fixture";

/**
 * How Agent H gets a `CredentialStore` to run the resolver against.
 *
 * Agent H is scoped to `evals/**` only — it must write nothing outside that
 * directory (see the Wave 2 brief). The real, persisted store
 * (`src/connections`'s `FileCredentialStore`) would create `.dino/` in the
 * process's cwd as a side effect of the very first read, which is a write
 * outside `evals/`. So this module never imports it. Instead it builds a
 * throwaway, in-memory `CredentialStore` and — mirroring exactly the "env
 * vars are optional bootstrap only" rule from `Docs/04-implementation-spec.md`
 * ("Configuration") and the real store's own `applyEnvBootstrap` — seeds it
 * from `TYPESAFE_API_KEY` / `TYPESAFE_MODEL` if present. Nothing here reads
 * `process.env` from inside `src/resolver` itself; that hard constraint
 * ("the key comes from `CredentialStore.readSecret`, never `process.env`")
 * is about the resolver package, not this harness, and stays true either way.
 *
 * As of this eval run: no live Typesafe key exists anywhere in this
 * worktree (`Docs/resolver.md`, "CredentialStore — fixture pending Agent E"
 * says so explicitly for the whole system, not just this package). So by
 * default this resolves to the same fully-unconfigured fixture the resolver
 * package itself uses, and every live call correctly, honestly returns
 * `IntentFailure{reason: "not_configured"}`. That is real signal, not a gap
 * to paper over — see `report.ts`'s "confidence curve" section and the final
 * report for how it's surfaced.
 */
export type CredentialSourceLabel = "unconfigured" | "env-seeded";

export interface CredentialSource {
  store: CredentialStore;
  label: CredentialSourceLabel;
  /** True once an actual secret is present, whatever produced it. */
  live: boolean;
}

export function selectCredentialSource(): CredentialSource {
  const secret = process.env.TYPESAFE_API_KEY?.trim();
  if (secret) {
    const model = process.env.TYPESAFE_MODEL?.trim();
    return {
      store: createFixtureCredentialStore({
        typesafe: { secret, settings: model ? { model } : {} },
      }),
      label: "env-seeded",
      live: true,
    };
  }
  return { store: createFixtureCredentialStore(), label: "unconfigured", live: false };
}
