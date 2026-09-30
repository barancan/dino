import type { FetchTool } from "../contracts/tool";

/**
 * Identity helper so a developer's `dino.config.ts` gets type inference on
 * `input`/`run` without writing out `FetchTool<Input>` by hand — the same
 * shape `defineIntents` gives the intent taxonomy. Exported from
 * `@dino/core/server` (not the root) purely to match where the example
 * imports it from; nothing here is server-secret.
 */
export function defineTool<TInput>(tool: FetchTool<TInput>): FetchTool<TInput> {
  return tool;
}
