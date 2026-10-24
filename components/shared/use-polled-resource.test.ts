// @vitest-environment happy-dom
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { SWRConfig } from "swr";
import { describe, expect, it, vi } from "vitest";

import { usePolledResource } from "./use-polled-resource";

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(SWRConfig, { value: { provider: () => new Map() } }, children);
type Status = { status: string; v: number };

describe("usePolledResource", () => {
  it("does not poll a resource that is already terminal", async () => {
    const fetchImpl = vi.fn();

    renderHook(
      () =>
        usePolledResource<Status>({
          url: "/api/x",
          fallbackData: { status: "completed", v: 0 },
          isTerminal: (d) => d.status === "completed",
          fetchImpl,
        }),
      { wrapper },
    );
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("replaces the fallback with fresh data while running", async () => {
    const body = JSON.stringify({ ok: true, data: { status: "running", v: 1 } });
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(body, { status: 200, headers: { etag: 'W/"1"' } }));

    const { result } = renderHook(
      () =>
        usePolledResource<Status>({
          url: "/api/x",
          fallbackData: { status: "running", v: 0 },
          isTerminal: () => false,
          fetchImpl,
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.data).toEqual({ status: "running", v: 1 }));
  });
});
