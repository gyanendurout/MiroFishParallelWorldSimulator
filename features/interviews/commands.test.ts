import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { trimToQuota } from "./commands";

describe("trimToQuota", () => {
  it("keeps the first agents of each segment in the engine draw order, not index order", async () => {
    const rows = [
      { id: "a1", segmentId: "A" },
      { id: "a2", segmentId: "A" },
      { id: "b1", segmentId: "B" },
      { id: "b2", segmentId: "B" },
      { id: "b3", segmentId: "B" },
    ];
    const repos = { agents: { findByIds: vi.fn().mockResolvedValue(rows) } };
    const drawn = ["b3", "a2", "b1", "a1", "b2"];
    const kept = await trimToQuota(repos as never, drawn, { A: 1, B: 2 });
    expect(kept).toEqual(["b3", "a2", "b1"]);
  });
});
