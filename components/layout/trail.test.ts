import { describe, expect, it } from "vitest";

import { backCrumb } from "./trail";

describe("backCrumb (UI §4.1: below 768 px the trail collapses to a back link)", () => {
  it("has no back link on the dashboard", () => {
    expect(backCrumb([])).toBeNull();
  });

  it("points at the closest linked ancestor", () => {
    const trail = [
      { label: "Scenarios", href: "/" },
      { label: "Paddle at $219", href: "/scenarios/1" },
      { label: "Run B" },
    ];

    expect(backCrumb(trail)).toEqual({ label: "Paddle at $219", href: "/scenarios/1" });
  });

  it("falls back to Scenarios", () => {
    expect(backCrumb([{ label: "Settings" }])).toEqual({ label: "Scenarios", href: "/" });
  });
});
