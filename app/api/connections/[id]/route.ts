import { NextResponse, type NextRequest } from "next/server";
import { credentialStore } from "@/connections";
import { resolveConnectionId, unknownConnectionResponse } from "../_lib";

/** GET /api/connections/:id — one connection's status. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const id = await resolveConnectionId(params);
  if (!id) return unknownConnectionResponse();
  const status = await credentialStore.status(id);
  return NextResponse.json(status);
}
