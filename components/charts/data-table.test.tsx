// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { DataTable, type ChartTable } from "./data-table";

afterEach(cleanup);

// Display strings sort wrongly as text ("100%" < "12%" < "8.0%"); the raw `share__sort` field carries the order.
const TABLE: ChartTable = {
  caption: "Share by segment",
  columns: [
    { key: "segment", label: "Segment" },
    { key: "share", label: "Share", numeric: true, sortKey: "share__sort" },
  ],
  rows: [
    { segment: "Club players", share: "12%", share__sort: 0.12 },
    { segment: "Coaches", share: "100%", share__sort: 1 },
    { segment: "Juniors", share: "8.0%", share__sort: 0.08 },
    { segment: "Lapsed", share: "—" },
  ],
};

const rowHeaders = (): string[] =>
  within(screen.getByRole("table"))
    .getAllByRole("rowheader")
    .map((cell) => cell.textContent ?? "");

describe("DataTable (UI §7.4 table twin)", () => {
  it("names each row by its first cell and never shows the raw sort fields", () => {
    render(<DataTable table={TABLE} />);

    expect(rowHeaders()).toEqual(["Club players", "Coaches", "Juniors", "Lapsed"]);
    expect(screen.queryByText("0.12")).toBeNull();
  });

  it("sorts a formatted column by its raw values, keeping missing values last", () => {
    render(<DataTable table={TABLE} />);
    const header = screen.getByRole("columnheader", { name: "Share" });

    fireEvent.click(within(header).getByRole("button"));
    expect(header.getAttribute("aria-sort")).toBe("ascending");
    expect(rowHeaders()).toEqual(["Juniors", "Club players", "Coaches", "Lapsed"]);

    fireEvent.click(within(header).getByRole("button"));
    expect(header.getAttribute("aria-sort")).toBe("descending");
    expect(rowHeaders()).toEqual(["Coaches", "Club players", "Juniors", "Lapsed"]);
  });
});
