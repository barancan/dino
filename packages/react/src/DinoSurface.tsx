"use client";

import type { ReactNode } from "react";
import type { ComponentId, RegionSpec, RenderContext } from "@dino/core";
import { useDino } from "./DinoProvider";
import type { ReactCatalog } from "./catalog";

/**
 * The tree walk, moved from `feature/poc-implementation`'s
 * `src/shell/SurfaceRenderer.tsx`. Walks the flat, ID-referenced component
 * graph and renders it — the piece neither `ComponentSpec` (which renders
 * only its OWN props, no notion of `children`) nor any primitive owns.
 *
 * M2 CONVENTION CHANGE from M1: `state.root` is now purely structural —
 * DinoSurface never renders the root component's OWN body, only walks its
 * `children`. Each direct child is grouped into the region named by its own
 * `slot` (defaulting to `layout.default`), and regions render in the
 * declaration order of `principles.layout.regions`, keyed on `kind`
 * (`Docs/06-runtime-design.md`, "Fixing the four smells"). A component's
 * OWN nested `children` (below a regioned entry) still render inline via
 * the same `renderTree` recursion M1 used — regions only group TOP-LEVEL
 * placements, not the whole tree.
 *
 * **Plain CSS, not Tailwind utilities** — this must render in a host with
 * no Tailwind at all (`Docs/06-runtime-design.md`, "Fixing the four
 * smells"). Classes below are `.dino-*`, styled against `@dino/react/theme.css`'s
 * `var(--dino-*)` tokens.
 */
export type RegionRenderer = (props: { name: string; spec: RegionSpec; children: ReactNode }) => ReactNode;

export interface DinoSurfaceProps {
  /** Per-region render overrides, keyed by region name — the default
   *  renderer (`RegionContainer` below) picks a container from `spec.kind`
   *  ("stack"/"grid"/"row"); a host that wants something else for one
   *  region (a custom grid, a carousel) supplies it here instead of
   *  reimplementing the whole surface. */
  layout?: Partial<Record<string, RegionRenderer>>;
}

function RegionContainer({ name, spec, children }: { name: string; spec: RegionSpec; children: ReactNode }) {
  const style = spec.kind === "grid" ? { gridTemplateColumns: `repeat(${spec.columns ?? 1}, minmax(0, 1fr))` } : undefined;
  return (
    <div className={`dino-region dino-region-${spec.kind}`} data-region={name} style={style}>
      {children}
    </div>
  );
}

export function DinoSurface<I extends string = string>({ layout: overrides }: DinoSurfaceProps = {}) {
  const { state, catalog, makeContext, layout } = useDino<I>();
  const root = state.components[state.root];
  const childIds = root?.children ?? [];

  const byRegion = new Map<string, ComponentId[]>();
  for (const id of childIds) {
    const component = state.components[id];
    const region = component?.slot ?? layout.default;
    const list = byRegion.get(region) ?? [];
    list.push(id);
    byRegion.set(region, list);
  }

  return (
    <div className="dino-surface">
      {Object.entries(layout.regions).map(([name, spec]) => {
        const ids = byRegion.get(name) ?? [];
        const children = <>{ids.map((id) => renderTree(id, state.components, catalog, makeContext))}</>;
        const override = overrides?.[name];
        return override ? <div key={name}>{override({ name, spec, children })}</div> : <RegionContainer key={name} name={name} spec={spec}>{children}</RegionContainer>;
      })}
    </div>
  );
}

function renderTree<I extends string>(
  id: ComponentId,
  components: Record<ComponentId, { id: string; type: string; props: Record<string, unknown>; children?: string[] }>,
  catalog: ReactCatalog<I>,
  makeContext: (componentId: ComponentId) => RenderContext,
): ReactNode {
  const component = components[id];
  if (!component) {
    return (
      <div key={id} role="alert" className="dino-surface-error">
        Unknown component id &quot;{id}&quot;
      </div>
    );
  }

  const spec = catalog.get(component.type);
  const body = spec ? (
    spec.render(component.props, makeContext(id))
  ) : (
    <div role="alert" className="dino-surface-error">
      Unknown component type &quot;{component.type}&quot; — rejected at the surface engine, never rendered blind.
    </div>
  );

  const children = component.children ?? [];
  if (children.length === 0) {
    return (
      <div key={id} data-component-id={id} data-component-type={component.type}>
        {body}
      </div>
    );
  }

  return (
    <div key={id} data-component-id={id} data-component-type={component.type} className="dino-surface-node">
      <div>{body}</div>
      <div className="dino-surface-children">
        {children.map((childId) => renderTree(childId, components, catalog, makeContext))}
      </div>
    </div>
  );
}
