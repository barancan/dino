import type { ComponentMeta, PatchValidator } from "../contracts/component";
import type { Layout } from "../contracts/layout";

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
/**
 * `ComponentMeta.composable` default is `true` (the field's own doc
 * comment, `contracts/component.ts`) — `composable === false` is the only
 * value that marks chrome. One predicate, used by both `composable()` and
 * `forIntent()` below, and by `createCatalogValidator`'s `validateProps` —
 * the single source `Docs/06-runtime-design.md`'s "Fixing the four smells"
 * asks for so "never offered" and "never placed" can't drift apart (M4).
 */
function isComposable<I extends string>(spec: ComponentMeta<I>): boolean {
  return spec.composable !== false;
}

export interface CatalogMeta<I extends string = string> {
  list(): ComponentMeta<I>[];
  get(type: string): ComponentMeta<I> | undefined;
  /** Every catalog entry whose `composable !== false` (default `true`) —
   *  chrome (`composable: false`) excluded. The one source `forIntent`
   *  (the composer's catalog listing) and `createCatalogValidator`'s
   *  `validateProps` (the `addComponent` rejection) both read (M4). */
  composable(): ComponentMeta<I>[];
  /** Every catalog entry whose `modes` includes this intent AND is
   *  composable — chrome never appears as a model option, for any intent
   *  (M4: `ComponentMeta.composable === false`, "Fixing the four smells"). */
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
    composable: () => [...byType.values()].filter(isComposable),
    forIntent: (intent) => [...byType.values()].filter((spec) => spec.modes.includes(intent) && isComposable(spec)),
  };
}

/**
 * Adapts a `CatalogMeta` into the `PatchValidator` the surface engine
 * (`packages/core/src/surface`) expects — the same narrowing
 * `feature/poc-implementation`'s `composer/validator.ts` did over its
 * `PropsSchemaLookup`, now expressed directly against `CatalogMeta` since
 * this package no longer has two parallel catalog types (server-safe meta
 * vs. render-carrying spec) to bridge between.
 *
 * `layout`, when given, wires `validateSlot` — the M2 declared-region
 * enforcement (`Docs/06-runtime-design.md`, "Fixing the four smells").
 * Omitted, the returned validator has no opinion on `slot` at all (M1
 * behavior, and what the property tests in `packages/core/src/surface`
 * still exercise).
 */
export function createCatalogValidator<I extends string = string>(catalog: CatalogMeta<I>, layout?: Layout): PatchValidator {
  return {
    validateProps(type, props) {
      const spec = catalog.get(type);
      if (!spec) return { ok: false, error: `unknown component type "${type}"` };
      // M4: chrome (`composable: false`) is rejected here exactly like an
      // unknown type — same shape, same code path, same "fail closed"
      // discipline (`Docs/06-runtime-design.md`, "Fixing the four smells").
      // `applyAddComponent`/`applyUpdateProps` (`surface/reducer.ts`) both
      // route through this one function, so this blocks the composer (or
      // anything else driving patches) from ever placing OR reconfiguring
      // chrome — only `coldStart`/the developer's own initial `SurfaceState`
      // can put one in the tree.
      if (!isComposable(spec)) {
        return { ok: false, error: `component type "${type}" is not composable — it is chrome, never placed by the composer` };
      }
      const result = spec.propsSchema.safeParse(props);
      return result.success ? { ok: true } : { ok: false, error: result.error.message };
    },
    validateSlot: layout
      ? (type, slot) => {
          const regionKey = slot ?? layout.default;
          const region = layout.regions[regionKey];
          if (!region) {
            return { ok: false, error: `region "${regionKey}" is not declared in principles.layout.regions` };
          }
          if (region.allow && !region.allow.includes(type)) {
            return {
              ok: false,
              error: `component type "${type}" is not allowed in region "${regionKey}" (allow: ${region.allow.join(", ")})`,
            };
          }
          return { ok: true };
        }
      : undefined,
  };
}
