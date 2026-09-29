import { NextResponse, type NextRequest } from "next/server";
import { credentialStore } from "@/connections";
import { resolveConnectionId, unknownConnectionResponse } from "../../_lib";

/**
 * POST /api/connections/:id/test — a cheap real call proving reachability and
 * auth. The primary debugging affordance for a POC built on providers that are
 * two weeks old. The result is redacted inside `credentialStore.test()` before it
 * ever reaches this handler, so there is nothing to strip here.
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const id = await resolveConnectionId(params);
  if (!id) return unknownConnectionResponse();

  const result = await credentialStore.test(id);
  return NextResponse.json(result);
}
