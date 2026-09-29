import type { z } from "zod";
import type { PatchValidator } from "@/contracts/component";

/**
 * The minimal structural shape `createCatalogValidator` actually needs —
 * `get(type).propsSchema`, nothing else. Deliberately narrower than the
 * full `ComponentCatalog` interface (`src/contracts/component.ts`), which
 * requires `render` on every entry. That widening is what lets this
 * function accept EITHER the real, client-side `catalog` from `@/ui`
 * (`Shell.tsx`'s use) OR `@/ui/catalogMeta.ts`'s server-safe, render-less
 * `catalogMeta` (`app/api/compose/route.ts`'s use) — both satisfy this
 * shape structurally, no cast, no stub `render` needed on the server side.
 */
export interface PropsSchemaLookup {
  get(type: string): { propsSchema: z.ZodType } | undefined;
}

/**
 * Adapts a `PropsSchemaLookup` into the `PatchValidator` interface
 * `ComposeInput.validator` and the surface engine's `applyPatch`/`applyBatch`
 * both expect (`src/contracts/component.ts`).
 */
export function createCatalogValidator(catalog: PropsSchemaLookup): PatchValidator {
  return {
    validateProps(type, props) {
      const spec = catalog.get(type);
      if (!spec) return { ok: false, error: `unknown component type "${type}"` };
      const result = spec.propsSchema.safeParse(props);
      return result.success ? { ok: true } : { ok: false, error: result.error.message };
    },
  };
}
