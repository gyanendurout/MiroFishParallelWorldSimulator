import { isValidElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { notify } = await import("./notify");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("notify.error (UI §5.8, §9: errors persist, can be dismissed, are announced assertively)", () => {
  it("keeps the toast until it is dismissed and gives it a close button", () => {
    notify.error("Couldn’t copy the table.");

    expect(toast.error).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ duration: Number.POSITIVE_INFINITY, closeButton: true }),
    );
  });

  it("announces the message as an alert", () => {
    notify.error("Couldn’t copy the table.");

    const title: unknown = toast.error.mock.calls[0]?.[0];
    expect(isValidElement(title)).toBe(true);
    const props = (title as ReactElement<{ role?: string; children?: unknown }>).props;
    expect(props).toEqual({ role: "alert", children: "Couldn’t copy the table." });
  });
});

describe("notify.success", () => {
  it("auto-dismisses and passes an optional action through", () => {
    const action = { label: "Undo", onClick: vi.fn() };

    notify.success("Seed removed", action);

    expect(toast.success).toHaveBeenCalledWith("Seed removed", { action });
  });
});
