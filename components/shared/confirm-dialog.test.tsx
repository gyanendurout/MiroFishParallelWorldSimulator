// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ConfirmDialog, ConfirmInline } from "./confirm-dialog";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderInline(onConfirm = vi.fn()) {
  render(
    <ConfirmInline
      triggerLabel="Cancel run"
      question="Cancel this run?"
      consequence="Days 1–3 are kept."
      safeLabel="Keep running"
      confirmLabel="Cancel run"
      onConfirm={onConfirm}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Cancel run" }));
  return onConfirm;
}

describe("ConfirmInline (UI §5.8)", () => {
  it("replaces the trigger with the question and focuses the safe button", () => {
    renderInline();

    expect(screen.getByText("Cancel this run?")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Keep running" }));
  });

  it("treats Escape as the safe choice", () => {
    renderInline();

    fireEvent.keyDown(screen.getByRole("group"), { key: "Escape" });

    expect(screen.queryByText("Cancel this run?")).toBeNull();
  });

  it("returns focus to the trigger when it reverts", () => {
    renderInline();

    fireEvent.keyDown(screen.getByRole("group"), { key: "Escape" });

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel run" }));
  });

  it("reverts after 10 seconds without a choice", () => {
    vi.useFakeTimers();
    renderInline();

    act(() => vi.advanceTimersByTime(10_000));

    expect(screen.queryByText("Cancel this run?")).toBeNull();
  });

  it("runs the confirmed action", async () => {
    const onConfirm = renderInline(vi.fn().mockResolvedValue(undefined));

    await act(async () =>
      fireEvent.click(screen.getAllByRole("button", { name: "Cancel run" }).at(-1) as HTMLElement),
    );

    expect(onConfirm).toHaveBeenCalledOnce();
  });
});

describe("ConfirmDialog (UI §5.8)", () => {
  it("enables the destructive button only after 'I understand'", () => {
    render(
      <ConfirmDialog
        open
        onOpenChange={vi.fn()}
        title="Delete this scenario?"
        consequence="Deletes 3 runs, 2 reports and 4 interviews. This can't be undone."
        keepLabel="Keep scenario"
        confirmLabel="Delete scenario"
        onConfirm={vi.fn()}
      />,
    );

    const destroy = screen.getByRole("button", { name: "Delete scenario" });
    expect(destroy.hasAttribute("disabled")).toBe(true);

    fireEvent.click(screen.getByRole("checkbox", { name: "I understand" }));

    expect(destroy.hasAttribute("disabled")).toBe(false);
  });
});
