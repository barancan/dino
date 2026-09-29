"use client";

import type { ReactNode } from "react";
import type { ComponentCatalog, RenderContext } from "@/contracts/component";
import type { ComponentId, SurfaceState } from "@/contracts/surface";
import { cx } from "@/ui/lib/cx";

export interface SurfaceRendererProps {
  state: SurfaceState;
  catalog: ComponentCatalog;
  /** One `RenderContext` per rendered node, closed over that node's own id —
   *  see `manipulate.ts`'s doc comment for why the closure (not payload
   *  alone) is what supplies `InputEvent.componentId`. */
  makeContext: (componentId: ComponentId) => RenderContext;
}

/**
 * Walks the flat, ID-referenced component graph (`src/contracts/surface.ts`)
 * and renders it. This is the piece neither `src/contracts/component.ts` nor
 * any Tier 1 primitive owns: a `ComponentSpec.render` renders only ITS OWN
 * props, with no notion of `children` — something has to walk `children` and
 * decide how siblings lay out, and that something is the shell, discovered
 * while building this slice (Docs/composer-shell.md, "Who walks the tree").
 *
 * The layout convention this package settled on: a node's own render output
 * comes first, then its children grouped by `SurfaceComponent.slot` (an
 * arbitrary string; the MONITOR cold start uses `"needs-you"` and
 * `"status"`, unmatched children fall into `"main"`). Recursive, not
 * root-only — `extend` composition can attach children anywhere, not only
 * under the root.
 */
export function SurfaceRenderer({ state, catalog, makeContext }: SurfaceRendererProps) {
  return <>{renderTree(state.root, state, catalog, makeContext)}</>;
}

function slotClassName(slot: string): string {
  if (slot === "status") return "grid grid-cols-2 gap-3 sm:grid-cols-4";
  return "flex flex-col gap-4";
}

function renderTree(id: ComponentId, state: SurfaceState, catalog: ComponentCatalog, makeContext: SurfaceRendererProps["makeContext"]): ReactNode {
  const component = state.components[id];
  if (!component) {
    return (
      <div key={id} role="alert" className="rounded-card border border-viz-status-critical/40 p-3 text-sm text-viz-status-critical">
        Unknown component id &quot;{id}&quot;
      </div>
    );
  }

  const spec = catalog.get(component.type);
  const body = spec ? (
    spec.render(component.props, makeContext(id))
  ) : (
    <div role="alert" className="rounded-card border border-viz-status-critical/40 p-3 text-sm text-viz-status-critical">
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

  const bySlot = new Map<string, ComponentId[]>();
  for (const childId of children) {
    const child = state.components[childId];
    const slot = child?.slot ?? "main";
    if (!bySlot.has(slot)) bySlot.set(slot, []);
    bySlot.get(slot)!.push(childId);
  }

  return (
    <div key={id} data-component-id={id} data-component-type={component.type} className="flex flex-col gap-6">
      <div>{body}</div>
      {[...bySlot.entries()].map(([slot, ids]) => (
        <div key={slot} data-slot={slot} className={cx(slotClassName(slot))}>
          {ids.map((childId) => renderTree(childId, state, catalog, makeContext))}
        </div>
      ))}
    </div>
  );
}
