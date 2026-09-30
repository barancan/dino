import type { z } from "zod";
import type { PatchValidator } from "../../contracts/component";

/** Accepts any props for any type. Used by the property tests, which are
 *  exercising the reducer's structural invariants, not validator wiring. */
export const permissiveValidator: PatchValidator = {
  validateProps: () => ({ ok: true }),
};

/** Rejects everything. Used to prove a validator failure blocks application
 *  (and, inside a batch, blocks the whole batch). */
export const rejectingValidator: PatchValidator = {
  validateProps: () => ({ ok: false, error: "rejectingValidator always rejects" }),
};

/** A minimal stand-in for the real catalog-backed validator (owned by agent
 *  C). Unknown types are treated as "no opinion" (ok) — this package only
 *  needs to prove it calls the validator and honors its verdict, not
 *  reimplement catalog membership checks. */
export function schemaValidator(schemas: Record<string, z.ZodType>): PatchValidator {
  return {
    validateProps(type, props) {
      const schema = schemas[type];
      if (!schema) return { ok: true };
      const result = schema.safeParse(props);
      return result.success ? { ok: true } : { ok: false, error: result.error.message };
    },
  };
}
