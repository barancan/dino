import { z } from "zod";
import { composeToolInputSchemaFor, patchWireSchemaFor, toSurfacePatch } from "./patchSchema";
import type { SurfacePatch } from "../../contracts/surface";

/**
 * Streams individual patches out of the emit tool call's `input_json_delta`
 * text as it arrives, instead of waiting for the whole
 * `{"patches":[...]}` object to finish. The array's first element is
 * frequently complete seconds before the array itself closes, and every
 * complete element is one more patch the caller can preview NOW (the
 * `skeleton` `TurnFrame` — never committed to history, see
 * `Docs/06-runtime-design.md`, "`ComposeFrame` gains").
 *
 * Deliberately NOT a general streaming-JSON parser: it only needs to find
 * the boundaries of top-level objects inside the `patches` array — a brace
 * depth counter that ignores braces inside strings (respecting `\"`
 * escapes) is enough, because `composeToolInputSchemaFor`'s JSON schema
 * guarantees the payload is exactly `{"patches":[ {...}, {...}, ... ]}` and
 * nothing else appears at that nesting depth.
 *
 * Moved from `feature/poc-implementation`'s `src/composer/incrementalPatches.ts`,
 * generalized over `I`.
 */
export class PatchStreamScanner<I extends string = string> {
  private buffer = "";
  private arrayStart: number | null = null;
  private consumed = 0;
  private depth = 0;
  private inString = false;
  private escaped = false;
  private elementStart: number | null = null;
  private readonly patchWireSchema: ReturnType<typeof patchWireSchemaFor<I>>;
  private readonly composeToolInputSchema: ReturnType<typeof composeToolInputSchemaFor<I>>;

  constructor(mode: z.ZodType<I>) {
    this.patchWireSchema = patchWireSchemaFor(mode);
    this.composeToolInputSchema = composeToolInputSchemaFor(mode);
  }

  /** Feed the next raw text delta. Returns any patches newly completed by
   *  this chunk, in order. Malformed elements are skipped, not thrown —
   *  streaming skeletons are best-effort; `finalize()` reports the
   *  authoritative parse of the whole buffer at the end. */
  push(deltaText: string): SurfacePatch<I>[] {
    this.buffer += deltaText;
    if (this.arrayStart === null) {
      const idx = this.buffer.indexOf("[");
      if (idx === -1) return [];
      this.arrayStart = idx;
      this.consumed = idx + 1;
    }

    const out: SurfacePatch<I>[] = [];
    let i = this.consumed;
    for (; i < this.buffer.length; i++) {
      const ch = this.buffer[i];
      if (this.inString) {
        if (this.escaped) {
          this.escaped = false;
        } else if (ch === "\\") {
          this.escaped = true;
        } else if (ch === '"') {
          this.inString = false;
        }
        continue;
      }
      if (ch === '"') {
        this.inString = true;
        continue;
      }
      if (ch === "{") {
        if (this.depth === 0) this.elementStart = i;
        this.depth++;
        continue;
      }
      if (ch === "}") {
        this.depth--;
        if (this.depth === 0 && this.elementStart !== null) {
          const raw = this.buffer.slice(this.elementStart, i + 1);
          const patch = this.tryParse(raw);
          if (patch) out.push(patch);
          this.elementStart = null;
        }
        continue;
      }
    }
    this.consumed = i;
    return out;
  }

  private tryParse(raw: string): SurfacePatch<I> | null {
    try {
      const json: unknown = JSON.parse(raw);
      const wire = this.patchWireSchema.safeParse(json);
      return wire.success ? toSurfacePatch(wire.data) : null;
    } catch {
      return null;
    }
  }

  /** The authoritative result: parses the full accumulated buffer as
   *  `{"patches":[...]}` and returns every patch, in order — including any
   *  the incremental scan above skipped or never got a chance to close
   *  (e.g. the model's very last patch, whose closing `}` and `]` arrive in
   *  the same final chunk as everything else). Throws if the whole buffer
   *  never became valid JSON matching the schema. */
  finalize(): SurfacePatch<I>[] {
    const input = this.composeToolInputSchema.parse(JSON.parse(this.buffer));
    return input.patches.map((p) => toSurfacePatch(p as never));
  }
}
