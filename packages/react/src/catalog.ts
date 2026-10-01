import type { ReactNode } from "react";
import type { ComponentMeta, RenderContext } from "@dino/core";

/**
 * The client-side, render-carrying twin of `@dino/core`'s `ComponentMeta` —
 * what `createDinoClient({ catalog })` needs ("catalog WITH render; no
 * keys", `Docs/06-runtime-design.md`, "The developer's first 30 lines").
 * `createDino({ catalog })` on the server takes the render-less
 * `ComponentMeta` from `createCatalogMeta` instead — a `ComponentSpec`
 * satisfies that shape structurally (it IS a `ComponentMeta` plus
 * `render`), so a developer's single `X.meta.ts` + `X.tsx` pair can feed
 * both catalogs without a second copy, exactly like
 * `feature/poc-implementation`'s `ui/catalogMeta.ts` vs. `ui/catalog.ts` split.
 */
export interface ComponentSpec<I extends string = string> extends ComponentMeta<I> {
  render: (props: Record<string, unknown>, ctx: RenderContext) => ReactNode;
}

export interface ReactCatalog<I extends string = string> {
  list(): ComponentSpec<I>[];
  get(type: string): ComponentSpec<I> | undefined;
  /** M4: mirrors `@dino/core`'s `CatalogMeta.composable()` — see that
   *  file's doc comment. `DinoProvider` passes a `ReactCatalog` wherever a
   *  render-free `CatalogMeta` is structurally expected (e.g.
   *  `createCatalogValidator(catalog, layout)`), so this has to exist here
   *  too, with the same semantics, or that call stops type-checking. */
  composable(): ComponentSpec<I>[];
  forIntent(intent: I): ComponentSpec<I>[];
}

/** Builds a `ReactCatalog` from the developer's `ComponentSpec` entries.
 *  Throws eagerly on a duplicate `type`, matching `createCatalogMeta`'s own
 *  "fail at boot" discipline. */
export function createReactCatalog<I extends string = string>(entries: readonly ComponentSpec<I>[]): ReactCatalog<I> {
  const byType = new Map<string, ComponentSpec<I>>();
  for (const spec of entries) {
    if (byType.has(spec.type)) {
      throw new Error(`createReactCatalog: duplicate ComponentSpec.type "${spec.type}"`);
    }
    byType.set(spec.type, spec);
  }
  const composableEntries = () => [...byType.values()].filter((spec) => spec.composable !== false);
  return {
    list: () => [...byType.values()],
    get: (type) => byType.get(type),
    composable: composableEntries,
    forIntent: (intent) => composableEntries().filter((spec) => spec.modes.includes(intent)),
  };
}
