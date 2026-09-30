import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { RecordList } from "./RecordList";
import { noopRenderContext } from "../lib/renderContext";

afterEach(cleanup);

const records = [
  { id: "r1", primary: "Paprika", secondary: "12 items" },
  { id: "r2", primary: "Cumin", secondary: "2 items" },
];

describe("RecordList", () => {
  it("renders a caption and every record", () => {
    render(<RecordList id="list" caption="Pantry" records={records} />);
    expect(screen.getByText("Pantry")).toBeTruthy();
    expect(screen.getByText("Paprika")).toBeTruthy();
    expect(screen.getByText("Cumin")).toBeTruthy();
  });

  it("renders the empty state when there are no records", () => {
    render(<RecordList id="list" caption="Pantry" records={[]} emptyState={{ title: "Nothing found" }} />);
    expect(screen.getByText("Nothing found")).toBeTruthy();
  });

  it("emits activate on row click, via ctx", () => {
    const emit = vi.fn();
    render(<RecordList id="list" caption="Pantry" records={records} ctx={noopRenderContext({ emit })} />);
    fireEvent.click(screen.getByText("Paprika"));
    expect(emit).toHaveBeenCalledWith("activate", { componentId: "list", recordId: "r1" });
  });

  it("flags a deleted record instead of hiding it", () => {
    render(<RecordList id="list" caption="Pantry" records={[{ id: "r1", primary: "Paprika", deleted: true }]} />);
    expect(screen.getByText("Paprika")).toBeTruthy();
    expect(screen.getByText(/removed upstream/)).toBeTruthy();
  });
});
