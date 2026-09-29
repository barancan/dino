import { z } from "zod";
import { connectionStatusSchema, type ConnectionId, type ConnectionStatus } from "@/contracts";

/**
 * The settings page's only line into E's API. No credential logic lives
 * here — every response is parsed through `connectionStatusSchema`
 * (`src/contracts/credentials.ts`), which has no `secret`/`key`/`token`
 * field and silently strips anything extra. That means even if a route were
 * ever stubbed or bugged into echoing a secret back, this function could not
 * hand it to a React component — there is no path through `.parse()` that
 * preserves an unrecognized key. See `SettingsPage.test.tsx` for the
 * regression test.
 */

export interface TestResult {
  ok: boolean;
  detail: string;
}
const testResultSchema = z.object({ ok: z.boolean(), detail: z.string() });

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function errorFrom(body: unknown, fallback: string): string {
  if (typeof body === "object" && body !== null && "error" in body) {
    const err = (body as { error: unknown }).error;
    if (typeof err === "string" && err.length > 0) return err;
  }
  return fallback;
}

export async function fetchAllStatuses(): Promise<ConnectionStatus[]> {
  const res = await fetch("/api/connections");
  const body = await readJson(res);
  if (!res.ok) throw new Error(errorFrom(body, `failed to load connections (${res.status})`));
  return z.array(connectionStatusSchema).parse(body);
}

export async function fetchStatus(id: ConnectionId): Promise<ConnectionStatus> {
  const res = await fetch(`/api/connections/${id}`);
  const body = await readJson(res);
  if (!res.ok) throw new Error(errorFrom(body, `failed to load ${id} (${res.status})`));
  return connectionStatusSchema.parse(body);
}

/**
 * `secret` lives only in this call's arguments and request body — never
 * assigned to a variable outside this function, never logged. The caller
 * (a `SecretField`'s `replace` handler) must clear its own draft state the
 * instant it invokes this.
 */
export async function putSecret(id: ConnectionId, secret: string): Promise<ConnectionStatus> {
  const res = await fetch(`/api/connections/${id}/secret`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret }),
  });
  const body = await readJson(res);
  if (!res.ok) throw new Error(errorFrom(body, `failed to save the credential (${res.status})`));
  return connectionStatusSchema.parse(body);
}

export async function putSettings(id: ConnectionId, settings: Record<string, unknown>): Promise<ConnectionStatus> {
  const res = await fetch(`/api/connections/${id}/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ settings }),
  });
  const body = await readJson(res);
  if (!res.ok) throw new Error(errorFrom(body, `failed to save settings (${res.status})`));
  return connectionStatusSchema.parse(body);
}

export async function testConnection(id: ConnectionId): Promise<TestResult> {
  const res = await fetch(`/api/connections/${id}/test`, { method: "POST" });
  const body = await readJson(res);
  if (!res.ok) throw new Error(errorFrom(body, `test failed (${res.status})`));
  return testResultSchema.parse(body);
}

const foldersResponseSchema = z.object({ folders: z.array(z.string()) });

export async function fetchDocsFolders(root: string): Promise<string[]> {
  const res = await fetch(`/api/packs/docs/folders?root=${encodeURIComponent(root)}`);
  const body = await readJson(res);
  if (!res.ok) throw new Error(errorFrom(body, `failed to list folders (${res.status})`));
  return foldersResponseSchema.parse(body).folders;
}
