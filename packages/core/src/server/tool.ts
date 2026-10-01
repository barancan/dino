import type { AnyTool } from "../contracts/tool";

/**
 * Identity helper so a developer's `dino.config.ts` gets type inference on
 * `input`/`run` (and, for an action tool, `summarize`) without writing out
 * `FetchTool<Input>`/`ActionTool<Input>` by hand — the same shape
 * `defineIntents` gives the intent taxonomy. Exported from
 * `@dino/core/server` (not the root) purely to match where the example
 * imports it from; nothing here is server-secret.
 *
 * M3: widened from `FetchTool<TInput>` to `AnyTool<TInput>` now that
 * `AnyTool` itself is the `FetchTool | ActionTool` union — one function
 * still serves both: `defineTool({ kind: "fetch", ... })` and
 * `defineTool({ kind: "action", ... })` both infer `TInput` off the
 * literal's own `input: z.ZodType<TInput>` field.
 */
export function defineTool<TInput>(tool: AnyTool<TInput>): AnyTool<TInput> {
  return tool;
}
