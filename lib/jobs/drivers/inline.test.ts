import { afterEach, describe, expect, it, vi } from "vitest";

import { defaultScheduler } from "./inline";

const { after } = vi.hoisted(() => ({ after: vi.fn() }));
vi.mock("next/server", () => ({ after }));

describe("defaultScheduler (ARCHITECTURE.md section 7.5)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    after.mockClear();
  });

  it("runs the queue in the background of the process outside Vercel", async () => {
    const task = vi.fn(async () => undefined);

    defaultScheduler(task);

    expect(task).toHaveBeenCalledOnce();
    expect(after).not.toHaveBeenCalled();
  });

  it("hands the queue to after() on Vercel, bounded by the calling route", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const task = vi.fn(async () => undefined);

    defaultScheduler(task);

    expect(after).toHaveBeenCalledWith(task);
    expect(task).not.toHaveBeenCalled();
  });
});
