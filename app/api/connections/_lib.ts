import { NextResponse } from "next/server";
import { connectionIdSchema, type ConnectionId } from "@/contracts";

/** Not a route — the leading underscore excludes it from Next's route resolution. */

export async function resolveConnectionId(
  params: Promise<{ id: string }>,
): Promise<ConnectionId | null> {
  const { id } = await params;
  const parsed = connectionIdSchema.safeParse(id);
  return parsed.success ? parsed.data : null;
}

export function unknownConnectionResponse() {
  return NextResponse.json({ error: "unknown connection id" }, { status: 404 });
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
