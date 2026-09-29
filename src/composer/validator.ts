import type { ComponentCatalog, PatchValidator } from "@/contracts/component";

/**
 * Adapts C's `ComponentCatalog` into the `PatchValidator` interface
 * `ComposeInput.validator` and the surface engine's `applyPatch`/`applyBatch`
 * both expect (`src/contracts/component.ts`). This is the one place in the
 * composer that imports `@/ui` — kept separate from `anthropicComposer.ts`
 * (which takes `catalogFor` by injection) so that package's own tests never
 * need to pull in React or the real primitives either.
 */
export function createCatalogValidator(catalog: ComponentCatalog): PatchValidator {
  return {
    validateProps(type, props) {
      const spec = catalog.get(type);
      if (!spec) return { ok: false, error: `unknown component type "${type}"` };
      const result = spec.propsSchema.safeParse(props);
      return result.success ? { ok: true } : { ok: false, error: result.error.message };
    },
  };
}
