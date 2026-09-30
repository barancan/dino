"use client";

import type { ReactNode } from "react";
import type { ComponentId, RenderContext } from "@dino/core";
import { useDino } from "./DinoProvider";
import type { ReactCatalog } from "./catalog";

/**
 * The tree walk, moved from `feature/poc-implementation`'s
 * `src/shell/SurfaceRenderer.tsx`. Walks the flat, ID-referenced component
 * graph and renders it — the piece neither `ComponentSpec` (which renders
 * only its OWN props, no notion of `children`) nor any primitive owns.
 *
 * M1 renders everything into ONE region (`"main"`) — declared multi-region
 * layout, per-region `kind`/`allow` enforcement, is M2 scope. This is the
 * seam: `slot` is still read off each `SurfaceComponent` (so a future
 * region-aware layout doesn't need a data-model change), it's just not
 * grouped by it yet.
 *
 * **Plain CSS, not Tailwind utilities** — this must render in a host with
 * no Tailwind at all (`Docs/06-runtime-design.md`, "Fixing the four
 * smells"). Classes below are `.dino-*`, styled against `@dino/react/theme.css`'s
 * `var(--dino-*)` tokens.
 */
export function DinoSurface<I extends string = string>() {
  const { state, catalog, makeContext } = useDino<I>();
  return <div className="dino-surface">{renderTree(state.root, state.components, catalog, makeContext)}</div>;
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
