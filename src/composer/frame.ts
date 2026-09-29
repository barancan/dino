import type { ComposeOutcome } from "@/contracts/provider";

/**
 * The wire shape `app/api/compose/route.ts` streams as newline-delimited
 * JSON, and `src/shell/Shell.tsx` reads via `readNdjson`. Lives here (not
 * defined inline in the route, where it originally was) so the shell never
 * has to import from `app/` to see it — `src/` packages should not depend on
 * `app/` route files; the route imports FROM `@/composer`, not the other way
 * around. See Docs/composer-shell.md, "Where composer failure actually
 * lives", for why `ComposeFrame` — not `ComposeOutcome` itself — is what
 * carries "not configured" / "unsupported mode" / "provider unreachable":
 * those are HTTP/route-layer concerns, not generation-layer ones, and
 * widening the frozen `ComposeOutcome` union to carry them would have been
 * the wrong place to put a route's own failure modes.
 */
export type ComposeFrame =
  | { ok: true; outcome: ComposeOutcome; final: boolean }
  | { ok: false; reason: "not_configured" | "unsupported_mode" | "provider_unreachable" | "invalid_request"; detail: string };

export function composeFrameLine(frame: ComposeFrame): string {
  return JSON.stringify(frame) + "\n";
}
