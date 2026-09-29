import { NextResponse, type NextRequest } from "next/server";
import { credentialStore } from "@/connections";
import { resolveConnectionId, unknownConnectionResponse, errorMessage } from "../../_lib";

/**
 * PUT /api/connections/:id/settings — non-secret config only (model id, or for
 * `docs`, `{ root, allowlist }`). Validated against the provider's own
 * `settingsSchema` inside the store; an invalid `docs` entry (missing root/
 * allowlist, a path outside the root, a symlink escape) is rejected with 400
 * rather than silently coerced.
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
  const settings =
    typeof body === "object" && body !== null && "settings" in body
      ? (body as { settings: unknown }).settings
      : body;
  if (typeof settings !== "object" || settings === null) {
    return NextResponse.json({ error: "settings must be an object" }, { status: 400 });
  }

  try {
    await credentialStore.setSettings(id, settings as Record<string, unknown>);
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 400 });
  }

  const status = await credentialStore.status(id);
  return NextResponse.json(status);
}
