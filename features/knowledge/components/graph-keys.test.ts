import type { KeyboardEvent } from "react";
import { describe, expect, it, vi } from "vitest";

import type { GraphNode } from "../graph-model";
import { handleGraphKey, type GraphKeyContext } from "./graph-keys";

const key = (k: string, extra: Partial<KeyboardEvent> = {}) => ({ key: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...extra }) as KeyboardEvent;
const node = (id: string, x: number, y: number) => ({ id, x, y }) as GraphNode;

function context(overrides: Partial<GraphKeyContext> = {}): GraphKeyContext {
  return {
    nodes: [node("a", 0, 0), node("b", 10, 0)],
    selectedId: "a",
    select: vi.fn(),
    cycle: vi.fn(),
    openDetail: vi.fn(),
    openList: vi.fn(),
    zoomBy: vi.fn(),
    fit: vi.fn(),
    blur: vi.fn(),
    ...overrides,
  };
}

describe("handleGraphKey (UI §9.3)", () => {
  it("moves with the arrows and starts at the first node when nothing is selected", () => {
    const ctx = context();
    expect(handleGraphKey(key("ArrowRight"), ctx)).toBe(true);
    expect(ctx.select).toHaveBeenCalledWith("b");

    const fresh = context({ selectedId: null });
    handleGraphKey(key("ArrowDown"), fresh);
    expect(fresh.select).toHaveBeenCalledWith("a");
  });

  it("cycles neighbours with N and Shift+N", () => {
    const ctx = context();
    handleGraphKey(key("n"), ctx);
    handleGraphKey(key("N", { shiftKey: true }), ctx);

    expect(ctx.cycle).toHaveBeenNthCalledWith(1, 1);
    expect(ctx.cycle).toHaveBeenNthCalledWith(2, -1);
  });

  it("zooms, fits, opens the list and detail", () => {
    const ctx = context();
    handleGraphKey(key("+"), ctx);
    handleGraphKey(key("-"), ctx);
    handleGraphKey(key("0"), ctx);
    handleGraphKey(key("l"), ctx);
    handleGraphKey(key("Enter"), ctx);

    expect(ctx.zoomBy).toHaveBeenCalledTimes(2);
    expect(ctx.fit).toHaveBeenCalled();
    expect(ctx.openList).toHaveBeenCalled();
    expect(ctx.openDetail).toHaveBeenCalled();
  });

  it("Escape clears the selection, then blurs", () => {
    const selected = context();
    handleGraphKey(key("Escape"), selected);
    expect(selected.select).toHaveBeenCalledWith(null);

    const none = context({ selectedId: null });
    handleGraphKey(key("Escape"), none);
    expect(none.blur).toHaveBeenCalled();
  });

  it("leaves browser zoom chords and unknown keys alone", () => {
    const ctx = context();

    expect(handleGraphKey(key("+", { ctrlKey: true }), ctx)).toBe(false);
    expect(handleGraphKey(key("0", { metaKey: true }), ctx)).toBe(false);
    expect(handleGraphKey(key("x"), ctx)).toBe(false);
    expect(ctx.zoomBy).not.toHaveBeenCalled();
  });
});
