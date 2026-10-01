import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { RecordList } from "./RecordList";
import { Prose } from "./Prose";
import { MetricTile } from "./MetricTile";
import { ProposalCard } from "./ProposalCard";

afterEach(cleanup);

/**
 * M4, `Docs/06-runtime-design.md`'s M4 row, "Done when" Level 1c: every
 * starter primitive renders in jsdom with NO Tailwind, its root carrying a
 * `dino-*` class, and no Tailwind utility literal anywhere in its rendered
 * HTML. jsdom never loads a stylesheet — this asserts the MARKUP itself
 * carries no Tailwind dependency, which is the thing that would actually
 * break in a host with no Tailwind pipeline (`examples/pantry` has none).
 */
const TAILWIND_UTILITY_TOKEN =
  /(^|\s)(text-[a-z0-9/-]+|bg-[a-z0-9/-]+|rounded(-[a-z0-9]+)?|flex|grid|p-[0-9]+|gap-[0-9]+)(\s|$)/;

function assertNoTailwind(container: HTMLElement, rootSelector: string) {
  const root = container.querySelector(rootSelector);
  expect(root, `expected to find ${rootSelector} in the rendered output`).toBeTruthy();
  expect(root!.className).toMatch(/\bdino-/);

  for (const el of [root!, ...Array.from(container.querySelectorAll("*"))]) {
    const className = typeof el.className === "string" ? el.className : "";
    expect(className, `Tailwind utility literal found on <${el.tagName.toLowerCase()} class="${className}">`).not.toMatch(TAILWIND_UTILITY_TOKEN);
  }
}

describe("starter primitives — no Tailwind, dino-* root", () => {
  it("RecordList", () => {
    const { container } = render(
      <RecordList
        id="list"
        caption="Pantry"
        records={[{ id: "r1", primary: "Paprika", secondary: "12 items" }]}
        columns={[{ key: "qty", label: "Qty" }]}
      />,
    );
    assertNoTailwind(container, "table.dino-record-list");
  });

  it("RecordList — empty state", () => {
    const { container } = render(<RecordList id="list" caption="Pantry" records={[]} emptyState={{ title: "Nothing found" }} />);
    assertNoTailwind(container, ".dino-record-list-empty");
  });

  it("Prose", () => {
    const { container } = render(
      <Prose
        blocks={[
          { kind: "heading", level: 1, text: "Paprika" },
          { kind: "paragraph", inline: [{ text: "We have 12 in stock.", source: { sourceId: "search_pantry", recordId: "item-1", label: "Paprika" } }] },
        ]}
      />,
    );
    assertNoTailwind(container, ".dino-prose");
  });

  it("MetricTile", () => {
    const { container } = render(
      <MetricTile id="tile" label="Expiring soon" value={4} status="warning" delta={{ value: -2, sinceLabel: "since yesterday" }} />,
    );
    assertNoTailwind(container, "button.dino-metric-tile");
  });

  it("ProposalCard", () => {
    const { container } = render(
      <ProposalCard
        id="prop_1"
        actionName="adjust_stock"
        summary="Change Paprika by -1"
        status="proposed"
        proposedAt="2026-10-01T09:00:00Z"
        reversible={true}
        now="2026-10-01T09:00:05Z"
      />,
    );
    assertNoTailwind(container, ".dino-proposal-card");
  });
});
