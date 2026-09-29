import { NextResponse } from "next/server";
import { credentialStore } from "@/connections";

/** GET /api/connections — every connection's status. Never a secret: see
 *  `ConnectionStatus` in src/contracts/credentials.ts. */
export async function GET() {
  const statuses = await credentialStore.statusAll();
  return NextResponse.json(statuses);
}
