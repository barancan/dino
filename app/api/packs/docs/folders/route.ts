import { NextResponse } from "next/server";
import { listFolders } from "@/packs/docs/listFolders";

/**
 * GET /api/packs/docs/folders?root=/abs/path
 *
 * For the settings UI's `FolderPicker` (agent C/I) — directory names only,
 * never file contents, and this runs BEFORE an allowlist exists (it's how
 * one gets built). `root` is read from the query string here, not the
 * `CredentialStore`, because the settings flow is: browse a candidate root,
 * then pick folders, then save both — the root being picked may not be
 * saved yet.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const root = new URL(request.url).searchParams.get("root");
  if (!root) {
    return NextResponse.json({ error: "missing required 'root' query parameter" }, { status: 400 });
  }
  const folders = await listFolders(root);
  return NextResponse.json({ folders });
}
