import { z } from "zod";
import type { ComponentMeta } from "../componentMeta";

/**
 * `SecretField` must be structurally incapable of rendering a secret, even
 * when handed one. That is enforced two ways:
 *
 *   1. The props schema has NO field for a current/plaintext secret value —
 *      only `maskedHint` (a string the caller has already masked server-side,
 *      e.g. "••••4f2a"). There is nothing in the render path that could
 *      reference an unmasked value, because no such prop exists to reference.
 *      An upstream bug that smuggled a real secret into an unknown prop key
 *      still can't reach the DOM: the component destructures an exact,
 *      closed set of props and ignores everything else.
 *   2. The one place a real secret DOES pass through this component — the
 *      "type a new secret" input — never becomes a controlled prop and is
 *      never sent through `updateProps`/`fastPath`. It lives in local React
 *      state only until submit, is cleared immediately after, and travels
 *      only via `ctx.emit("replace", …)` toward the server-side credential
 *      store (E). It NEVER becomes a SurfacePatch, because a SurfacePatch can
 *      be pinned, exported or logged — a secret must never be able to reach
 *      any of those paths.
 */
export const secretFieldProps = z.object({
  id: z.string(),
  label: z.string(),
  configured: z.boolean(),
  /** Pre-masked by the server. Never a full value — see module doc. */
  maskedHint: z.string().optional(),
  helpText: z.string().optional(),
  /** Whether the "type a new value" form is open — pure UI state, safe to
   *  round-trip through SurfaceState because it carries no secret. */
  replacing: z.boolean().optional(),
  error: z.string().optional(),
});
export type SecretFieldProps = z.infer<typeof secretFieldProps>;

export const secretFieldMeta: ComponentMeta = {
  type: "SecretField",
  tier: 1,
  description:
    "A write-only credential input: shows a masked hint and a Replace affordance, " +
    "never a readable value — there is no prop and no code path in this component " +
    "that can render a secret. Use on the settings page for any API key or token. " +
    "Never choose this for anything that should be visible again later; if a value " +
    "needs to be read back, it isn't a secret and this is the wrong component.",
  modes: ["LOCATE", "MONITOR", "INVESTIGATE", "COMPARE", "SYNTHESIZE", "DRAFT"],
  propsSchema: secretFieldProps,
  manipulations: [
    {
      action: "toggleReplace",
      payloadSchema: z.object({ componentId: z.string(), replacing: z.boolean() }),
      describe: (payload) => ((payload as { replacing: boolean }).replacing ? "Replace this credential" : "Cancel replacing this credential"),
      fastPath: (payload) => {
        const { componentId, replacing } = payload as { componentId: string; replacing: boolean };
        return [{ op: "updateProps", id: componentId, props: { replacing } }];
      },
    },
    {
      action: "replace",
      payloadSchema: z.object({ componentId: z.string(), value: z.string().min(1) }),
      describe: () => "Save a new credential value",
      // Deliberately NO fastPath. A secret must never become a SurfacePatch —
      // patches can be pinned, exported or logged. This manipulation is
      // resolved server-side only, by E's CredentialStore.
    },
  ],
};
