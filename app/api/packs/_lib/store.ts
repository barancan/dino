import type { CredentialStore } from "@/contracts/credentials";
import { createFixtureCredentialStore } from "@/packs/linear/testSupport/fixtureCredentialStore";
import { createLinearAdapter } from "@/packs/linear/adapter";
import { createDocsAdapter } from "@/packs/docs/adapter";
import { ChangeTracker as LinearChangeTracker } from "@/packs/linear/core/changeDetection";
import { ChangeTracker as DocsChangeTracker } from "@/packs/docs/core/changeDetection";

/**
 * TODO(agent E): swap this for the real, file-backed `CredentialStore` once
 * `src/connections/**` lands (Wave 1, parallel to this package — it does not
 * exist in this tree yet, so it cannot be imported).
 *
 * Every package that needs a credential is specified to build against the
 * `CredentialStore` *interface* and ship a fixture implementation
 * (`Docs/04-implementation-spec.md`, "Wave 1 is fully disjoint..."). This is
 * that fixture, promoted to module-singleton scope so these route handlers
 * have something to construct adapters against today. It never reads
 * `process.env` — only `setSecret`/`setSettings` through the `CredentialStore`
 * API, exactly like the real store's contract. Integration (wiring the real
 * store in here) is a one-line change once E ships, not a rewrite: swap the
 * import, keep everything downstream identical, because everything downstream
 * only ever consumes the `CredentialStore` interface.
 */
const credentialStore: CredentialStore = createFixtureCredentialStore();

export function getCredentialStore(): CredentialStore {
  return credentialStore;
}

const linearAdapter = createLinearAdapter({ credentialStore });
const docsAdapter = createDocsAdapter({ credentialStore });

export function getLinearAdapter() {
  return linearAdapter;
}

export function getDocsAdapter() {
  return docsAdapter;
}

// One tracker per pack, held at module scope so successive polls against the
// same running server see deltas rather than a full re-sync each time. Lost
// on restart — acceptable for a localhost POC; `.dino/` persistence is agent
// E/G's concern, not this pack's.
export const linearChangeTracker = new LinearChangeTracker("linear");
export const docsChangeTracker = new DocsChangeTracker("docs");
