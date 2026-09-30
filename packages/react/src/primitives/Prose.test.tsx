import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { Prose } from "./Prose";
import { noopRenderContext } from "../lib/renderContext";

afterEach(cleanup);

describe("Prose", () => {
  it("renders headings, paragraphs and lists", () => {
    render(
      <Prose
        blocks={[
          { kind: "heading", level: 1, text: "Paprika" },
          { kind: "paragraph", inline: [{ text: "We have 12 in stock." }] },
          { kind: "list", items: [[{ text: "smoked" }], [{ text: "sweet" }]] },
        ]}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Paprika" })).toBeTruthy();
    expect(screen.getByText("We have 12 in stock.")).toBeTruthy();
    expect(screen.getByText("smoked")).toBeTruthy();
  });

  it("emits citeSource when a cited span's marker is clicked", () => {
    const emit = vi.fn();
    const source = { sourceId: "search_pantry", recordId: "item-1", label: "Paprika" };
    render(
      <Prose
        blocks={[{ kind: "paragraph", inline: [{ text: "In stock.", source }] }]}
        ctx={noopRenderContext({ emit })}
      />,
    );
    fireEvent.click(screen.getByLabelText(/Show source: Paprika/));
    expect(emit).toHaveBeenCalledWith("citeSource", { sourceRef: source });
  });
});
