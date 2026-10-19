// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { MetricTile } from "./metric-tile";

afterEach(cleanup);

describe("MetricTile (dataviz stat-tile contract, UI §5.4 + §11.3)", () => {
  it("shows median, band, signed delta and base", () => {
    render(
      <MetricTile
        label="Awareness"
        value="41%"
        band="36–47%"
        delta={{ text: "▲ 6 pts", tone: "positive" }}
        base="n = 3 · 80 agents"
      />,
    );

    expect(screen.getByText("41%")).toBeTruthy();
    expect(screen.getByText("(36–47%)")).toBeTruthy();
    expect(screen.getByText("▲ 6 pts").className).toContain("text-positive-ink");
    expect(screen.getByText("n = 3 · 80 agents")).toBeTruthy();
  });

  it("shows a dash and when data starts before Day 1", () => {
    render(<MetricTile label="Intent" value={null} base="n = 3 · 80 agents" />);

    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.getByText("Starts after Day 1")).toBeTruthy();
  });
});
