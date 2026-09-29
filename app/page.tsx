import { randomUUID } from "node:crypto";
import { credentialStore } from "@/connections";
import { getCachedAttention, buildMonitorColdStart, Onboarding, Shell } from "@/shell";

/**
 * The ambient MONITOR cold start (Agent G, ADR 0008's vertical slice).
 * "The app opens on a composed MONITOR surface — never a blank box, never
 * an empty text field as the primary affordance." (What must be true when
 * you are done.)
 *
 * A Server Component, deliberately — NOT the RSC streaming mechanism ADR
 * 0001 rules out (`ai/rsc`'s `streamUI`), just ordinary Next.js data
 * fetching for the first paint. This is what makes "precompute... so open
 * is instant" concrete: the attention queue and the deterministic MONITOR
 * surface are ready before any HTML reaches the browser, not fetched after
 * mount. `<Shell>` (a client component) takes over from there for every
 * turn after the first.
 *
 * `force-dynamic` because this reads the credential store and Linear on
 * every request — nothing here may be baked in at build time.
 */
export const dynamic = "force-dynamic";

export default async function Home() {
  const linearStatus = await credentialStore.status("linear");
  if (!linearStatus.configured) {
    return <Onboarding reason="no_connections" />;
  }

  let attentionItems;
  try {
    attentionItems = await getCachedAttention(credentialStore);
  } catch (err) {
    return <Onboarding reason="linear_unreachable" detail={err instanceof Error ? err.message : String(err)} />;
  }

  const now = new Date();
  const initialState = buildMonitorColdStart(randomUUID(), attentionItems, now);

  return <Shell initialState={initialState} initialAttentionItems={attentionItems} />;
}
