"use client";

import { z } from "zod";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { noopRenderContext } from "../lib/renderContext";
import { formatRelativeTime } from "../lib/format";
import { StatusBadge, type Status } from "../primitives/shared/StatusBadge";

const healthSchema = z.enum(["healthy", "unhealthy", "checking", "unknown"]);
export type ConnectionHealth = z.infer<typeof healthSchema>;

const HEALTH_TO_VIZ: Record<ConnectionHealth, Status> = {
  healthy: "good",
  unhealthy: "critical",
  checking: "warning",
  unknown: "warning",
};
const HEALTH_LABEL: Record<ConnectionHealth, string> = {
  healthy: "Healthy",
  unhealthy: "Unhealthy",
  checking: "Checking…",
  unknown: "Not configured",
};

export const connectionRowProps = z.object({
  id: z.string(),
  name: z.string(),
  configured: z.boolean(),
  health: healthSchema,
  /** Masked hint if this connection type has a secret (docs does not). */
  maskedHint: z.string().optional(),
  lastCheckedAt: z.string().optional(),
  lastError: z.string().optional(),
  errorExpanded: z.boolean().optional(),
  now: z.string().optional(),
});
export type ConnectionRowProps = z.infer<typeof connectionRowProps>;

export interface ConnectionRowComponentProps extends ConnectionRowProps {
  ctx?: RenderContext;
}

export function ConnectionRow({
  id,
  name,
  configured,
  health,
  maskedHint,
  lastCheckedAt,
  lastError,
  errorExpanded = false,
  now,
  ctx = noopRenderContext(),
}: ConnectionRowComponentProps) {
  const nowDate = now ? new Date(now) : new Date();

  const test = () => {
    ctx.reportInteraction("selecting");
    ctx.emit("test", { componentId: id, connectionId: id });
  };

  const toggleError = () => {
    ctx.emit("toggleError", { componentId: id, errorExpanded: !errorExpanded });
  };

  return (
    <div className="flex flex-col gap-1 border-b border-border-subtle py-3 last:border-b-0">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="font-medium">{name}</span>
          <StatusBadge label={configured ? HEALTH_LABEL[health] : "Not configured"} status={configured ? HEALTH_TO_VIZ[health] : "warning"} />
        </div>
        <button
          type="button"
          disabled={!configured || health === "checking"}
          onClick={test}
          className="rounded-pill border border-border px-3 py-1 text-sm font-medium hover:bg-surface-secondary disabled:opacity-40"
        >
          Test connection
        </button>
      </div>
      <div className="flex items-center gap-3 text-xs text-content-tertiary">
        {maskedHint && <span className="font-mono">{maskedHint}</span>}
        {lastCheckedAt && <span>Checked {formatRelativeTime(lastCheckedAt, nowDate)}</span>}
      </div>
      {lastError && (
        <div>
          <button type="button" className="text-xs text-viz-status-critical underline" aria-expanded={errorExpanded} onClick={toggleError}>
            {errorExpanded ? "Hide error" : "Show error"}
          </button>
          {errorExpanded && (
            <p role="alert" className="mt-1 text-xs text-viz-status-critical">
              {lastError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export const connectionRowSpec: ComponentSpec = {
  type: "ConnectionRow",
  tier: 1,
  description:
    "One row in the settings page's connections list: name, status (icon + label, " +
    "never a bare dot), a Test connection action, and a disclosable last error. Use " +
    "only inside the settings surface, one per configured provider (Anthropic, OpenAI, " +
    "Typesafe, Linear, Docs). This is the primary debugging affordance of the whole " +
    "POC — a user proves reachability without reading a stack trace.",
  modes: ["LOCATE", "MONITOR", "INVESTIGATE", "COMPARE", "SYNTHESIZE", "DRAFT"],
  propsSchema: connectionRowProps,
  manipulations: [
    {
      action: "test",
      payloadSchema: z.object({ componentId: z.string(), connectionId: z.string() }),
      describe: (payload) => `Test the ${(payload as { connectionId: string }).connectionId} connection`,
      // No fastPath: a real reachability check requires a server round trip.
    },
    {
      action: "toggleError",
      payloadSchema: z.object({ componentId: z.string(), errorExpanded: z.boolean() }),
      describe: (payload) => ((payload as { errorExpanded: boolean }).errorExpanded ? "Show the connection error" : "Hide the connection error"),
      fastPath: (payload) => {
        const { componentId, errorExpanded } = payload as { componentId: string; errorExpanded: boolean };
        return [{ op: "updateProps", id: componentId, props: { errorExpanded } }];
      },
    },
  ],
  render: (props, ctx) => <ConnectionRow {...connectionRowProps.parse(props)} ctx={ctx} />,
};
