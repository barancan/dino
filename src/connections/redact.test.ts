import { describe, it, expect } from "vitest";
import { redactSecret } from "./redact";

describe("redactSecret", () => {
  it("strips a known secret by exact match", () => {
    const secret = "my-exact-secret-value";
    const out = redactSecret(`request failed, key was ${secret}`, [secret]);
    expect(out).not.toContain(secret);
    expect(out).toContain("[REDACTED]");
  });

  it("strips an OpenAI-shaped key even when not passed as a known secret", () => {
    const out = redactSecret("Incorrect API key provided: sk-abcdefghijklmnopqrstuvwxyz1234567890");
    expect(out).not.toMatch(/sk-[A-Za-z0-9]{20,}/);
    expect(out).toContain("[REDACTED]");
  });

  it("strips a Linear-shaped key", () => {
    const out = redactSecret("invalid token lin_api_abcdefghijklmnopqrstuvwxyz");
    expect(out).not.toContain("lin_api_abcdefghijklmnopqrstuvwxyz");
  });

  it("strips a generic long opaque token (the shape most provider keys share)", () => {
    const token = "aB3dEfGhIjKlMnOpQrStUvWxYz012345";
    const out = redactSecret(`unauthorized: ${token}`);
    expect(out).not.toContain(token);
  });

  it("leaves ordinary error text untouched", () => {
    const out = redactSecret("Anthropic API returned 429 Too Many Requests.");
    expect(out).toBe("Anthropic API returned 429 Too Many Requests.");
  });

  it("ignores null/undefined/short entries in the known-secrets list", () => {
    expect(() => redactSecret("fine", [null, undefined, "ab"])).not.toThrow();
  });
});
