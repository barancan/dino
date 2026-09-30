import { z } from "zod";

/**
 * `z.toJSONSchema` on `.min(1)` / `.nonnegative()` emits `minItems` /
 * `minimum`, which Anthropic's `strict: true` tool grammar rejects
 * (`Docs/06-runtime-design.md`, "The tools inversion"). The surface engine's
 * reducer already validates those constraints at apply time, so stripping
 * them here loses nothing — it just keeps the wire schema strict-compatible.
 *
 * Also forces `additionalProperties: false` on every object node that
 * doesn't already declare it — a second, defense-in-depth pass at the
 * strict-tool constraint, since `additionalProperties: false` plus every
 * property `required` is the other half of what `strict: true` demands.
 */
export function toStrictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  return strip(json) as Record<string, unknown>;
}

function strip(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strip);
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === "minItems" || key === "minimum") continue;
      out[key] = strip(value);
    }
    if (out.type === "object" && out.additionalProperties === undefined) {
      out.additionalProperties = false;
    }
    return out;
  }
  return node;
}
