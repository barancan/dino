import { NextResponse } from "next/server";
import type { DataQuery } from "@/contracts/pack";
import { getDocsAdapter, getLinearAdapter } from "../_lib/store";

/**
 * GET /api/packs/:pack?kind=&text=&since=&limit=&team=&project=&state=&assignee=&label=
 *
 * Thin query-string -> DataQuery translation over whichever adapter `pack`
 * names. Errors are never swallowed into a 200 with an empty array — an
 * adapter failure (e.g. Linear unconfigured or unreachable) surfaces as a
 * non-2xx response with the message, per the "failures surface" hard
 * constraint.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ pack: string }> },
): Promise<NextResponse> {
  const { pack } = await params;
  const url = new URL(request.url);
  const sp = url.searchParams;

  const query: DataQuery = {
    ...(sp.get("kind") ? { kind: sp.get("kind")! } : {}),
    ...(sp.get("text") ? { text: sp.get("text")! } : {}),
    ...(sp.get("since") ? { since: sp.get("since")! } : {}),
    ...(sp.get("limit") ? { limit: Number(sp.get("limit")) } : {}),
    filters: {
      ...(sp.get("team") ? { team: sp.get("team")! } : {}),
      ...(sp.get("project") ? { project: sp.get("project")! } : {}),
      ...(sp.get("state") ? { state: sp.get("state")! } : {}),
      ...(sp.get("assignee") ? { assignee: sp.get("assignee")! } : {}),
      ...(sp.get("label") ? { label: sp.get("label")! } : {}),
    },
  };

  const adapter = pack === "linear" ? getLinearAdapter() : pack === "docs" ? getDocsAdapter() : null;
  if (!adapter) {
    return NextResponse.json({ error: `unknown pack "${pack}"` }, { status: 404 });
  }

  try {
    const records = await adapter.fetch(query);
    return NextResponse.json({ records });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
