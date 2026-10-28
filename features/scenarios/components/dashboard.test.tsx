// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { dashboardSamples, SAMPLE_NOW } from "../samples";
import { Dashboard } from "./dashboard";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));

afterEach(cleanup);

describe("Dashboard states (UI §6.1)", () => {
  it("invites a first scenario when there are none, and still offers the New scenario action", () => {
    render(<Dashboard summaries={[]} templates={[]} now={SAMPLE_NOW} />);

    expect(screen.getByText("Nothing simulated yet.")).toBeDefined();
    expect(screen.getAllByRole("link", { name: /New scenario/ }).length).toBeGreaterThan(0);
  });

  it("lists scenarios instead of the empty state when there are some", () => {
    render(<Dashboard summaries={dashboardSamples} templates={[]} now={SAMPLE_NOW} />);

    expect(screen.queryByText("Nothing simulated yet.")).toBeNull();
    expect(screen.getAllByRole("article").length).toBeGreaterThan(0);
  });
});
