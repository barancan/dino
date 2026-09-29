import type { CredentialStore } from "@/contracts/credentials";
import { credentialStore as realCredentialStore } from "@/connections";
import { createLinearAdapter } from "@/packs/linear/adapter";
import { createDocsAdapter } from "@/packs/docs/adapter";
import { ChangeTracker as LinearChangeTracker } from "@/packs/linear/core/changeDetection";
import { ChangeTracker as DocsChangeTracker } from "@/packs/docs/core/changeDetection";

/**
 * Agent E's real, file-backed `CredentialStore` (`src/connections/store.ts`).
 * This used to be a module-local fixture with its own TODO to swap it in once
 * `src/connections/**` landed — it has, and this is that swap, done while
 * building the MONITOR vertical slice (ADR 0008). Every package downstream
 * only ever consumed the `CredentialStore` *interface*, so nothing else in
 * this module changes shape. Before this swap, Linear/docs settings saved
 * through `/api/connections` were invisible to these adapters, which read a
 * second, permanently-empty fixture store — a real integration gap, invisible
 * to a type audit because both stores satisfy the same interface.
 */
const credentialStore: CredentialStore = realCredentialStore;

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
