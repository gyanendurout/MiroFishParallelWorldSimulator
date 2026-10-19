// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ChartFigure } from "./chart-figure";

afterEach(cleanup);

const TABLE = {
  caption: "Awareness by day",
  columns: [
    { key: "day", label: "Day" },
    { key: "value", label: "Awareness", numeric: true },
  ],
  rows: [{ day: "Day 1", value: "8.0%" }],
};

function renderFigure(state: "ready" | "loading" | "error" | "empty" = "ready") {
  render(
    <ChartFigure
      title="Awareness doubled after the price reveal"
      source="Run B · n = 80"
      summary="Awareness rose from 8.0% to 41%."
      table={TABLE}
      csvFilename="awareness.csv"
      height={280}
      state={state}
    >
      <div>plot</div>
    </ChartFigure>,
  );
}

describe("ChartFigure (UI §5.6, §7.4)", () => {
  it("describes the chart with the summary sentence", () => {
    renderFigure();

    const figure = screen.getByRole("figure");
    const describedBy = figure.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(describedBy)?.textContent).toBe(
      "Awareness rose from 8.0% to 41%.",
    );
  });

  it("swaps the plot for its table twin", () => {
    renderFigure();

    fireEvent.click(screen.getByRole("button", { name: "Table view" }));

    expect(screen.queryByText("plot")).toBeNull();
    expect(screen.getByRole("table", { name: "Awareness by day" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Table view" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("shows a chart-sized skeleton on first load", () => {
    renderFigure("loading");

    expect(screen.queryByText("plot")).toBeNull();
  });

  it.each(["loading", "error", "empty"] as const)(
    "offers no table view or CSV while %s, when there is nothing to show",
    (state) => {
      renderFigure(state);

      expect(screen.queryByRole("button", { name: "Table view" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Download CSV" })).toBeNull();
    },
  );
});
