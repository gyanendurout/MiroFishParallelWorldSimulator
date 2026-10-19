import { describe, expect, it, vi } from "vitest";

import type { Database } from "@/lib/db/client";
import { UpstreamDbError } from "@/lib/utils/errors";

import { createProgressReporter } from "./progress";

const { findById, append } = vi.hoisted(() => ({
  findById: vi.fn(),
  append: vi.fn<(event: { readonly message: string }) => Promise<void>>(async () => undefined),
}));

vi.mock("@/lib/db/repositories", () => ({
  createRepositories: () => ({ worlds: { findById }, jobEvents: { append } }),
}));

const SCENARIO = "0192f1b4-0000-7000-8000-0000000000c1";
const WORLD = "0192f1b4-0000-7000-8000-0000000000c2";

describe("createProgressReporter subject lookup (M1)", () => {
  it("looks the subject up again after a failed lookup instead of keeping the failure", async () => {
    findById
      .mockRejectedValueOnce(new UpstreamDbError())
      .mockResolvedValue({ id: WORLD, scenarioId: SCENARIO });
    const reporter = createProgressReporter({
      getDb: async () => ({}) as Database,
      subject: { kind: "world", id: WORLD },
      logLevel: "info",
    });

    await expect(reporter.log("info", "world.step", "first")).rejects.toBeInstanceOf(
      UpstreamDbError,
    );
    await reporter.log("info", "world.step", "second");
    await reporter.log("info", "world.step", "third");

    expect(findById).toHaveBeenCalledTimes(2);
    expect(append.mock.calls.map(([event]) => event.message)).toEqual(["second", "third"]);
  });
});
