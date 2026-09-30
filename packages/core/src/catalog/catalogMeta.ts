import type { ComponentMeta, PatchValidator } from "../contracts/component";

/**
 * A lookup over `ComponentMeta` entries, generic over the developer's intent
 * taxonomy `I`. Built once at `createDino()` boot from `config.catalog`
 * (itself built by the developer calling `createCatalogMeta()` over every
 * `X.meta.ts` they wrote — see `packages/core/README.md`).
 *
 * Moved from `feature/poc-implementation`'s `src/ui/catalogMeta.ts`
 * (`ComponentMetaCatalog`), generalized over `I` instead of the old
 * hardcoded `Mode` union, and with `forMode` renamed `forIntent` to match
 * this package's own vocabulary (`intents`, not `modes`).
 */
export interface CatalogMeta<I extends string = string> {
  list(): ComponentMeta<I>[];
  get(type: string): ComponentMeta<I> | undefined;
  /** Every catalog entry whose `modes` includes this intent. */
  forIntent(intent: I): ComponentMeta<I>[];
}

/**
 * Builds a `CatalogMeta` from the developer's `ComponentMeta` entries.
 * Throws eagerly on a duplicate `type` — the same "fail at boot, not at
 * first request" discipline `createDino()` uses throughout
 * (`Docs/06-runtime-design.md`, "The developer's first 30 lines").
 */
export function createCatalogMeta<I extends string = string>(
  entries: readonly ComponentMeta<I>[],
): CatalogMeta<I> {
  const byType = new Map<string, ComponentMeta<I>>();
  for (const spec of entries) {
    if (byType.has(spec.type)) {
      throw new Error(`createCatalogMeta: duplicate ComponentMeta.type "${spec.type}"`);
    }
    byType.set(spec.type, spec);
  }
  return {
    list: () => [...byType.values()],
    get: (type) => byType.get(type),
    forIntent: (intent) => [...byType.values()].filter((spec) => spec.modes.includes(intent)),
  };
}

/**
 * Adapts a `CatalogMeta` into the `PatchValidator` the surface engine
 * (`packages/core/src/surface`) expects — the same narrowing
 * `feature/poc-implementation`'s `composer/validator.ts` did over its
 * `PropsSchemaLookup`, now expressed directly against `CatalogMeta` since
 * this package no longer has two parallel catalog types (server-safe meta
 * vs. render-carrying spec) to bridge between.
 */
export function createCatalogValidator<I extends string = string>(catalog: CatalogMeta<I>): PatchValidator {
  return {
    validateProps(type, props) {
      const spec = catalog.get(type);
      if (!spec) return { ok: false, error: `unknown component type "${type}"` };
      const result = spec.propsSchema.safeParse(props);
      return result.success ? { ok: true } : { ok: false, error: result.error.message };
    },
  };
}
