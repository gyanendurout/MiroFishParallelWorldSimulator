// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ErrorState } from "./error-state";

afterEach(cleanup);

describe("ErrorState (UI §5.8)", () => {
  it("states what happened, why, and offers Retry", () => {
    const onRetry = vi.fn();
    render(
      <ErrorState
        title="Couldn't fetch example.com/launch."
        body="The site didn't answer within 10 seconds."
        onRetry={onRetry}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(screen.getByText("Couldn't fetch example.com/launch.")).toBeTruthy();
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("keeps technical details behind a disclosure", () => {
    render(
      <ErrorState
        title="Run failed."
        body="Resume picks up after Day 3."
        details={{ requestId: "req-42", code: "INTERNAL" }}
      />,
    );

    const summary = screen.getByText("Technical details");
    expect(summary.closest("details")?.open).toBe(false);
    expect(screen.getByText(/req-42/)).toBeTruthy();
  });
});
