import type { ConnectionStatus } from "@/contracts";
import type { ConnectionHealth } from "@/ui/settings/ConnectionRow";

/**
 * `ConnectionStatus.health` ("unknown" | "ok" | "failing", from E's contract)
 * and `ConnectionRow`'s own health enum ("healthy" | "unhealthy" | "checking"
 * | "unknown", from C's component) are deliberately different vocabularies —
 * the row's includes "checking", a purely client-side in-flight state E's
 * store never persists. This is the seam between them.
 */
export function toRowHealth(status: ConnectionStatus, checking: boolean): ConnectionHealth {
  if (checking) return "checking";
  switch (status.health) {
    case "ok":
      return "healthy";
    case "failing":
      return "unhealthy";
    default:
      return "unknown";
  }
}
