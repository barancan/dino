/**
 * Thrown when the provider's HTTP call itself fails (network, non-2xx, or a
 * response that never produced a well-formed tool call). The composer never
 * catches these to retry into another provider or a default — ADR 0002's "no
 * fallback" discipline and invariant 7 ("no silent fallbacks... never an
 * automatic provider switch") apply to the composer exactly as they apply to
 * the resolver. The caller (the `/api/compose` route) is what turns this into
 * a visible, typed failure response — see `Docs/composer-shell.md`.
 */
export class ComposerProviderError extends Error {
  constructor(
    message: string,
    readonly reason: "unreachable" | "http_error" | "invalid_response" | "no_tool_call",
  ) {
    super(message);
    this.name = "ComposerProviderError";
  }
}
