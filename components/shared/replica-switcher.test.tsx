// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ReplicaSwitcher, type ReplicaDot } from "./replica-switcher";

afterEach(cleanup);

const STATUSES: readonly ReplicaDot[] = ["done", "running", "failed"];

describe("ReplicaSwitcher (UI §11.3)", () => {
  it("names each replica with its status, never by colour alone", () => {
    render(
      <ReplicaSwitcher
        count={3}
        value={0}
        onChange={vi.fn()}
        dotFor={(index) => STATUSES[index] ?? "waiting"}
      />,
    );

    expect(screen.getByRole("radio", { name: "Replica 1 of 3, completed" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Replica 3 of 3, failed" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Replica 2 of 3, running" })).toBeTruthy();
  });

  it("keeps plain names when no statuses are known", () => {
    render(<ReplicaSwitcher count={2} value={1} onChange={vi.fn()} />);

    expect(screen.getByRole("radio", { name: "Replica 2 of 2" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Replica 1 of 2" })).toBeTruthy();
  });
});
