// Own database: it fills the global queue.
import { describe, expect, it } from "vitest";

import { POST } from "@/app/api/run-groups/route";

import { holdJobs, setupApiDatabase } from "../helpers/api-db";
import { readyWorld } from "../helpers/fixtures";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase();

describe("MAX_QUEUED_RUNS (API.md section 1.6)", () => {
  it("answers 429 when queued plus running replicas would pass 28", async () => {
    const { worldId } = await readyWorld();
    holdJobs();
    const json = {
      worldId,
      variant: { label: "v" },
      config: { schedule: { kind: "custom", hours: [12] }, replicas: 3 },
      events: [],
    };
    for (let n = 0; n < 9; n += 1) dataOf(await call(POST, "/api/run-groups", { json }), 201);
    expect(
      errorOf(await call(POST, "/api/run-groups", { json }), 429, "LIMIT_EXCEEDED").details,
    ).toEqual({
      limit: "MAX_QUEUED_RUNS",
      max: 28,
      actual: 30,
    });
  });
});
