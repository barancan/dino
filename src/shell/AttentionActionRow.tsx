"use client";

import type { AttentionItem } from "@/contracts/pack";

/**
 * "Forward dependency, handled deliberately. The attention queue's in-place
 * actions come from K, which lands in Wave 3. Build the queue with action
 * affordances rendered and visibly disabled, wired to an injected action
 * port that K implements. Do not stub them as silently dead buttons, and do
 * not block on K." (Agent G requirement, the callout before the numbered
 * list.)
 *
 * `RecordList` (C's Tier 1 primitive) has no per-row action-button slot —
 * its manipulations are select/sort/activate, not "propose an action on
 * this record" (`src/ui/primitives/RecordList.tsx`). Rather than reach into
 * C's owned path to add one, this is a companion panel this package owns
 * outright: real buttons, honestly disabled, naming exactly what's missing
 * and why, rather than a component that looks interactive and silently does
 * nothing on click. See Docs/composer-shell.md, "The K forward dependency".
 */
export interface ActionPort {
  /** K's real signature isn't specified yet (Wave 3) — this is a
   *  placeholder shape close enough to `ActionSpec.execute` in
   *  `src/contracts/action.ts` that wiring the real port later should be a
   *  small diff, not a rewrite. */
  propose: (actionId: string, params: Record<string, unknown>) => Promise<void>;
}

const DISABLED_TITLE = "Wired for Agent K's approval flow (Wave 3) — not implemented in this vertical slice.";

export function AttentionActionRow({ items, actionPort }: { items: readonly AttentionItem[]; actionPort?: ActionPort }) {
  if (items.length === 0) return null;
  const disabled = !actionPort;

  return (
    <div className="flex flex-col gap-2 rounded-card border border-border-subtle p-3">
      <p className="text-xs font-semibold uppercase tracking-[-0.32px] text-content-tertiary">Quick actions</p>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.record.id} className="flex items-center justify-between gap-3 text-sm">
            <span className="truncate text-content-secondary">{item.record.title}</span>
            <span className="flex shrink-0 gap-1.5">
              <button
                type="button"
                disabled={disabled}
                aria-disabled={disabled}
                title={DISABLED_TITLE}
                className="rounded-pill border border-border px-2.5 py-1 text-xs font-medium text-content-tertiary disabled:cursor-not-allowed disabled:opacity-50"
              >
                Mark done
              </button>
              <button
                type="button"
                disabled={disabled}
                aria-disabled={disabled}
                title={DISABLED_TITLE}
                className="rounded-pill border border-border px-2.5 py-1 text-xs font-medium text-content-tertiary disabled:cursor-not-allowed disabled:opacity-50"
              >
                Snooze
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
