// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { PageHeader } from "./page-header";

afterEach(cleanup);

describe("PageHeader (UI §5.1)", () => {
  it("renders the question as the page's only h1 and joins meta with middots", () => {
    render(
      <PageHeader
        title="How will the pickleball community react to our new paddle at $219?"
        meta={["3 seeds", "214 entities", "80 agents"]}
      />,
    );

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByText("3 seeds · 214 entities · 80 agents")).toBeTruthy();
  });

  it("puts the dek in the lead style", () => {
    render(
      <PageHeader title="A question of at least twenty characters" dek="Curious but price-wary." />,
    );

    expect(screen.getByText("Curious but price-wary.").className).toContain("text-lead");
  });
});
