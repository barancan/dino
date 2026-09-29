/**
 * Redaction for anything derived from a provider response before it is persisted
 * as `lastError` or returned from `test()`. A provider error can legitimately echo
 * request state back (some APIs quote the offending header in a 401 body), so this
 * is not optional hygiene — it is the thing standing between a network error and a
 * leaked key.
 *
 * Two layers:
 *  1. Strip every secret we actually hold, by exact substring match.
 *  2. Strip anything that merely *looks* like a key — long opaque tokens, and the
 *     common `sk-...` / `Bearer ...` shapes — in case the leaked value belongs to a
 *     connection other than the one being tested, or arrives before we've loaded it.
 */

// Provider key prefixes we know about, plus the generic long-opaque-token shape
// most API keys share (OpenAI, Anthropic, Linear, Typesafe all issue tokens in
// this family: 20+ chars of base62/underscore/hyphen with no whitespace).
const KEY_SHAPED = /\b(?:sk-[A-Za-z0-9_-]{10,}|lin_api_[A-Za-z0-9]{10,}|Bearer\s+[A-Za-z0-9._-]{10,}|[A-Za-z0-9][A-Za-z0-9_-]{23,})\b/g;

export function redactSecret(
  text: string,
  knownSecrets: readonly (string | null | undefined)[] = [],
): string {
  let out = text;
  for (const secret of knownSecrets) {
    if (secret && secret.trim().length >= 4) {
      out = out.split(secret).join("[REDACTED]");
    }
  }
  out = out.replace(KEY_SHAPED, "[REDACTED]");
  return out;
}
