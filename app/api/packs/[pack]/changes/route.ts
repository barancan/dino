import { NextResponse } from "next/server";
import type { DataRecord } from "@/contracts/pack";
import { docsChangeTracker, getDocsAdapter, getLinearAdapter, linearChangeTracker } from "../../_lib/store";

/**
 * GET /api/packs/:pack/changes
 *
 * Polling-based change detection (ADR 0006 — a localhost POC has no public
 * callback URL for webhooks). Each call re-fetches the pack's records and
 * diffs them against what this server last saw, returning ONLY the delta as
 * an `ExternalChange`. The first call after a server start is the baseline —
 * everything is "new" because nothing has been "seen" yet — every call after
 * that returns only what moved. See `src/packs/linear/core/changeDetection.ts`.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ pack: string }> },
): Promise<NextResponse> {
  const { pack } = await params;
  const now = new Date().toISOString();

  try {
    let records: DataRecord[];
    if (pack === "linear") {
      records = await getLinearAdapter().fetch({ kind: "issue" });
      return NextResponse.json(linearChangeTracker.next(records, now));
    }
    if (pack === "docs") {
      records = await getDocsAdapter().fetch({});
      return NextResponse.json(docsChangeTracker.next(records, now));
    }
    return NextResponse.json({ error: `unknown pack "${pack}"` }, { status: 404 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
