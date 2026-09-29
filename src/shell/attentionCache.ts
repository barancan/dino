import type { CredentialStore } from "@/contracts/credentials";
import type { AttentionItem } from "@/contracts/pack";
import { computeLinearAttention } from "@/packs/linear/attentionService";

/**
 * "Precompute on data change and cache, so open is instant. Do not generate
 * on page load." (Agent G requirement 2.) A real implementation invalidates
 * on the pack's own change detection; this is the honest, buildable-today
 * version of that for a single-process localhost POC — a short TTL memo, so
 * navigating back to `/` (or a fast-refresh reload during development)
 * doesn't refetch Linear and recompute attention every time, while staying
 * correct within one polling interval. `Shell.tsx`'s own live poll
 * (`ATTENTION_POLL_MS` in Shell.tsx) is what actually keeps the OPEN page
 * current after this initial paint — this cache only bounds how often the
 * SERVER-rendered cold start recomputes.
 */
const TTL_MS = 10_000;

let cached: { items: AttentionItem[]; at: number } | null = null;
let inflight: Promise<AttentionItem[]> | null = null;

export async function getCachedAttention(credentialStore: CredentialStore): Promise<AttentionItem[]> {
  const now = Date.now();
  if (cached && now - cached.at < TTL_MS) return cached.items;
  if (inflight) return inflight;

  inflight = computeLinearAttention({ credentialStore })
    .then((items) => {
      cached = { items, at: Date.now() };
      return items;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Test-only: forces the next call to recompute. */
export function resetAttentionCache(): void {
  cached = null;
  inflight = null;
}
