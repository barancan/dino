import fs from "node:fs";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { connectionIdSchema } from "@/contracts";
import { makeTempStoreDir, removeDir } from "./test-helpers";

// No test here may hit a live API: every provider's network path is mocked so the
// suite is deterministic and runnable offline / in CI.
vi.mock("@typesafe-ai/sdk", () => ({
  TypeSafeClient: vi.fn().mockImplementation(() => ({
    models: { list: vi.fn().mockRejectedValue(new Error("no network in tests")) },
  })),
}));
vi.mock("@linear/sdk", () => ({
  LinearClient: vi.fn().mockImplementation(() => ({
    get viewer() {
      return Promise.reject(new Error("no network in tests"));
    },
  })),
}));

// Imported after the mocks above so the provider modules pick them up.
import { GET as getAll } from "../../app/api/connections/route";
import { GET as getOne } from "../../app/api/connections/[id]/route";
import { PUT as putSecret, DELETE as deleteSecret } from "../../app/api/connections/[id]/secret/route";
import { PUT as putSettings } from "../../app/api/connections/[id]/settings/route";
import { POST as postTest } from "../../app/api/connections/[id]/test/route";

let dir: string;
const ENV_KEYS = [
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "TYPESAFE_API_KEY",
  "LINEAR_API_KEY",
  "DOCS_ROOT",
  "DOCS_ALLOWLIST",
] as const;
let savedEnv: Record<string, string | undefined>;

beforeEach(() => {
  dir = makeTempStoreDir();
  process.env.DINO_STORE_PATH = dir;
  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("no network in tests")));
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  delete process.env.DINO_STORE_PATH;
  removeDir(dir);
});

function collectKeys(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const v of value) collectKeys(v, out);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      out.push(k.toLowerCase());
      collectKeys(v, out);
    }
  }
  return out;
}

const FORBIDDEN_KEYS = ["secret", "apikey", "key", "token"];

async function jsonOf(res: Response): Promise<unknown> {
  return res.json();
}

describe("no API route response contains a secret — every route, every connection", () => {
  for (const id of connectionIdSchema.options) {
    it(`${id}: GET all, GET one, PUT secret, PUT settings, POST test, DELETE secret`, async () => {
      const params = Promise.resolve({ id });
      const fingerprint = `FINGERPRINT-${id}-${"x".repeat(20)}`;
      const bodies: unknown[] = [];

      if (id === "docs") {
        const root = makeTempStoreDir();
        fs.mkdirSync(`${root}/journal`);
        bodies.push(
          await jsonOf(
            await putSettings(
              new NextRequest(`http://localhost/api/connections/${id}/settings`, {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ settings: { root, allowlist: ["journal"] } }),
              }),
              { params },
            ),
          ),
        );
        // docs has no secret: the secret route must refuse it, and refuse it
        // without echoing anything back.
        const secretAttempt = await putSecret(
          new NextRequest(`http://localhost/api/connections/${id}/secret`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ secret: fingerprint }),
          }),
          { params },
        );
        expect(secretAttempt.status).toBe(400);
        bodies.push(await jsonOf(secretAttempt));
        removeDir(root);
      } else {
        bodies.push(
          await jsonOf(
            await putSecret(
              new NextRequest(`http://localhost/api/connections/${id}/secret`, {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ secret: fingerprint }),
              }),
              { params },
            ),
          ),
        );
      }

      bodies.push(await jsonOf(await getAll()));
      bodies.push(
        await jsonOf(
          await getOne(new NextRequest(`http://localhost/api/connections/${id}`), { params }),
        ),
      );
      bodies.push(
        await jsonOf(
          await postTest(
            new NextRequest(`http://localhost/api/connections/${id}/test`, { method: "POST" }),
            { params },
          ),
        ),
      );

      if (id !== "docs") {
        bodies.push(
          await jsonOf(
            await deleteSecret(
              new NextRequest(`http://localhost/api/connections/${id}/secret`, { method: "DELETE" }),
              { params },
            ),
          ),
        );
      }

      const combined = JSON.stringify(bodies);
      expect(combined).not.toContain(fingerprint);
      for (const body of bodies) {
        for (const key of collectKeys(body)) {
          expect(FORBIDDEN_KEYS).not.toContain(key);
        }
      }
    });
  }

  it("an unknown connection id 404s on every route rather than falling through", async () => {
    const params = Promise.resolve({ id: "not-a-real-connection" });
    expect((await getOne(new NextRequest("http://localhost/api/connections/x"), { params })).status).toBe(404);
    expect(
      (
        await putSecret(
          new NextRequest("http://localhost/api/connections/x/secret", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ secret: "whatever" }),
          }),
          { params },
        )
      ).status,
    ).toBe(404);
    expect(
      (await postTest(new NextRequest("http://localhost/api/connections/x/test", { method: "POST" }), { params }))
        .status,
    ).toBe(404);
  });

  it("GET /api/connections lists every connection id, never a secret, even when all are configured", async () => {
    for (const id of connectionIdSchema.options) {
      if (id === "docs") continue;
      await putSecret(
        new NextRequest(`http://localhost/api/connections/${id}/secret`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ secret: `secret-for-${id}` }),
        }),
        { params: Promise.resolve({ id }) },
      );
    }
    const body = (await jsonOf(await getAll())) as Array<{ id: string; configured: boolean }>;
    expect(body.map((s) => s.id).sort()).toEqual([...connectionIdSchema.options].sort());
    const text = JSON.stringify(body);
    for (const id of connectionIdSchema.options) {
      if (id === "docs") continue;
      expect(text).not.toContain(`secret-for-${id}`);
    }
  });
});
