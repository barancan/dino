import { NextResponse, type NextRequest } from "next/server";
import { credentialStore } from "@/connections";
import { resolveConnectionId, unknownConnectionResponse, errorMessage } from "../../_lib";

/**
 * PUT /api/connections/:id/secret — write-only. The response is the connection's
 * status (presence, masked hint, health), never the secret just written: there is
 * no code path anywhere in this route back to `req.body.secret`.
 */
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const id = await resolveConnectionId(params);
  if (!id) return unknownConnectionResponse();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "request body must be JSON" }, { status: 400 });
  }
  const secret = typeof body === "object" && body !== null && "secret" in body ? (body as { secret: unknown }).secret : undefined;
  if (typeof secret !== "string" || !secret.trim()) {
    return NextResponse.json({ error: "secret must be a non-empty string" }, { status: 400 });
  }

  try {
    await credentialStore.setSecret(id, secret);
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 400 });
  }

  const status = await credentialStore.status(id);
  return NextResponse.json(status);
}

/** DELETE /api/connections/:id/secret — forgets the credential entirely. */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const id = await resolveConnectionId(params);
  if (!id) return unknownConnectionResponse();

  await credentialStore.clearSecret(id);
  const status = await credentialStore.status(id);
  return NextResponse.json(status);
}
