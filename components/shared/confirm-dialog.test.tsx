// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  it("keeps the question on screen while the action runs, even on Escape", async () => {
    const action = deferred();
    renderInline(vi.fn(() => action.promise));

    await act(async () =>
      fireEvent.click(screen.getAllByRole("button", { name: "Cancel run" }).at(-1) as HTMLElement),
    );
    fireEvent.keyDown(screen.getByRole("group"), { key: "Escape" });

    expect(screen.getByText("Cancel this run?")).toBeTruthy();
    await act(async () => action.resolve());
    expect(screen.queryByText("Cancel this run?")).toBeNull();
  });

  it("keeps Escape from also closing an enclosing sheet", () => {
    const onSheetKeyDown = vi.fn();
    render(
      <div onKeyDown={onSheetKeyDown}>
        <ConfirmInline
          triggerLabel="Remove seed"
          question="Remove this seed?"
          safeLabel="Keep seed"
          confirmLabel="Remove seed"
          onConfirm={vi.fn()}
        />
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove seed" }));

    fireEvent.keyDown(screen.getByRole("group"), { key: "Escape" });

    expect(onSheetKeyDown).not.toHaveBeenCalled();
  });
});

function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function renderDialog(overrides: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    title: "Delete this scenario?",
    consequence: "Deletes 3 runs, 2 reports and 4 interviews. This can't be undone.",
    keepLabel: "Keep scenario",
    confirmLabel: "Delete scenario",
    onConfirm: vi.fn(),
    ...overrides,
  };
  render(<ConfirmDialog {...props} />);
  return props;
}

describe("ConfirmDialog states (UI §5.8)", () => {
  it("focuses the safe button when it opens", async () => {
    renderDialog();

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Keep scenario" })),
    );
  });

  it("closes on Escape while idle", async () => {
    const { onOpenChange } = renderDialog();

    fireEvent.keyDown(screen.getByRole("button", { name: "Keep scenario" }), { key: "Escape" });

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("cannot be dismissed while the delete runs", async () => {
    const action = deferred();
    const { onOpenChange } = renderDialog({ onConfirm: vi.fn(() => action.promise) });
    fireEvent.click(screen.getByRole("checkbox", { name: "I understand" }));

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete scenario" })));
    const keep = screen.getByRole("button", { name: "Keep scenario" });
    fireEvent.click(keep);
    fireEvent.keyDown(keep, { key: "Escape" });

    expect(keep.hasAttribute("disabled")).toBe(true);
    expect(onOpenChange).not.toHaveBeenCalled();
    await act(async () => action.resolve());
  });

  it("clears 'I understand' when it closes", () => {
    renderDialog();
    const understood = screen.getByRole("checkbox", { name: "I understand" });
    fireEvent.click(understood);

    fireEvent.click(screen.getByRole("button", { name: "Keep scenario" }));

    expect((understood as HTMLInputElement).checked).toBe(false);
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
