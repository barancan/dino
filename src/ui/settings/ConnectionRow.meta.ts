import { z } from "zod";
import type { ComponentMeta } from "../componentMeta";

const healthSchema = z.enum(["healthy", "unhealthy", "checking", "unknown"]);
export type ConnectionHealth = z.infer<typeof healthSchema>;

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

export const connectionRowMeta: ComponentMeta = {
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
};
