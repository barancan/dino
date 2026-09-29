import { NextResponse } from "next/server";
import { computeLinearAttention } from "@/packs/linear/attentionService";
import { getCredentialStore } from "../../_lib/store";

/**
 * GET /api/packs/linear/attention
 *
 * What ranks the ambient cold start. Deterministic — see
 * `src/packs/linear/core/attention.ts`; this route only wires the real
 * gateway to it and serializes the result.
 */
export async function GET(): Promise<NextResponse> {
  try {
    const items = await computeLinearAttention({ credentialStore: getCredentialStore() });
    return NextResponse.json({ items });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
