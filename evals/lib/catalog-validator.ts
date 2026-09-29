import type { ComponentCatalog, PatchValidator } from "@/contracts/component";
import { catalog as realCatalog } from "@/ui";

/**
 * A real `PatchValidator` built from Agent C's real, merged component
 * catalog — not a stand-in. `applyPatch`/`applyBatch` (Agent A) take a
 * validator by injection rather than importing `src/ui` themselves
 * (`src/contracts/component.ts`'s `PatchValidator` doc comment); this is
 * that injection point, wired for real for the eval harness.
 */
export function catalogValidator(catalog: ComponentCatalog = realCatalog): PatchValidator {
  return {
    validateProps(type, props) {
      const spec = catalog.get(type);
      if (!spec) return { ok: false, error: `unknown component type "${type}"` };
      const result = spec.propsSchema.safeParse(props);
      return result.success ? { ok: true } : { ok: false, error: result.error.message };
    },
  };
}
