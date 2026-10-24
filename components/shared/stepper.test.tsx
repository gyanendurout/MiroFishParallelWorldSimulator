// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Stepper, stepState } from "./stepper";

afterEach(cleanup);

describe("Stepper (UI §5.2)", () => {
  it("derives marker states", () => {
    expect([0, 1, 2].map((index) => stepState(index, 1, []))).toEqual([
      "complete",
      "current",
      "upcoming",
    ]);
    expect(stepState(0, 1, [0])).toBe("error");
  });

  it("links completed steps and marks the current one", () => {
    render(
      <Stepper
        steps={["Question & template", "Seeds", "Population"]}
        current={1}
        hrefFor={(index) => `/scenarios/new?step=${index + 1}`}
      />,
    );

    expect(screen.getByRole("link", { name: /Question & template/ }).getAttribute("href")).toBe(
      "/scenarios/new?step=1",
    );
    expect(screen.getAllByText("Seeds").some((node) => node.closest("[aria-current='step']"))).toBe(
      true,
    );
    expect(screen.queryByRole("link", { name: /Population/ })).toBeNull();
  });
});
