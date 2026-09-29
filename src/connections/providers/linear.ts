import { z } from "zod";
import { LinearClient } from "@linear/sdk";
import type { ProviderSpec } from "@/contracts";
import { errorMessage } from "../util";

/** No configurable settings in this POC — a single personal API token, one
 *  workspace. Not settled by the spec beyond the secret itself; left empty rather
 *  than inventing scoping (team/project filters) nobody asked for. */
export const linearSettingsSchema = z.object({}).strict();

/** `viewer` — the standard cheap "who am I" query, proving the token is valid. */
export const linearProvider: ProviderSpec = {
  id: "linear",
  label: "Linear",
  models: [],
  defaultModel: "",
  settingsSchema: linearSettingsSchema,
  async test(secret) {
    try {
      const client = new LinearClient({ apiKey: secret });
      const me = await client.viewer;
      return { ok: true, detail: `Linear API reachable as ${me.displayName || me.email}.` };
    } catch (err) {
      return { ok: false, detail: `Could not reach the Linear API: ${errorMessage(err)}` };
    }
  },
};
