import { beforeAll, describe, expect, it, vi } from "vitest";

import { POST as estimateRoute } from "@/app/api/run-groups/estimate/route";
import { POST } from "@/app/api/run-groups/route";
import { POST as createWorldRoute } from "@/app/api/scenarios/[id]/worlds/route";
import type { CreateRunGroupResult } from "@/features/runs/commands";
import { getRepositories } from "@/lib/db/repositories";
import { getJobDriver } from "@/lib/jobs/driver";

import { holdJobs, setupApiDatabase } from "../helpers/api-db";
import { readyWorld } from "../helpers/fixtures";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase("all");
let scenarioId = "";
let worldId = "";
beforeAll(async () => {
  ({ scenarioId, worldId } = await readyWorld());
});

const draft = (overrides: Record<string, unknown> = {}) => ({
  worldId,
  variant: { label: "$219", variables: { price: 219 } },
  events: [],
  ...overrides,
});
const post = (json: unknown) => call(POST, "/api/run-groups", { json });
const EVENT = {
  day: 1,
  time: "10:00",
  authorKind: "brand",
  platform: "feed",
  title: "Launch post",
  content: "The Kestrel Apex is here at ${{price}}.",
};

describe("POST /api/run-groups (R14)", () => {
  it("creates a queued group with paired replica seeds and emits run-start", async () => {
    const enqueue = holdJobs();
    const created = dataOf<CreateRunGroupResult>(await post(draft()), 201);
    expect(created.runGroup).toMatchObject({
      status: "queued",
      replicas: 3,
      config: { preset: "standard", maxActivePerRound: 40, narrativeEvery: 4 },
    });
    const base = created.runGroup.baseSeed;
    expect(created.runs.map((run) => [run.replicaIndex, run.seed, run.status])).toEqual([
      [0, base, "queued"],
      [1, base + 1, "queued"],
      [2, base + 2, "queued"],
    ]);
    expect(created.estimate.usd.group).toBeGreaterThan(0);
    expect(enqueue).toHaveBeenCalledWith({
      name: "run/start.requested",
      id: `run-start:${created.runGroup.id}`,
      data: { runGroupId: created.runGroup.id },
    });
  });

  it("stores events in their schedule round and rejects bad events", async () => {
    holdJobs();
    const created = dataOf<CreateRunGroupResult>(
      await post(
        draft({
          config: { schedule: { kind: "custom", hours: [12, 12] }, replicas: 1 },
          events: [EVENT],
        }),
      ),
      201,
    );
    expect(await (await getRepositories()).runEvents.listByGroup(created.runGroup.id)).toEqual([
      expect.objectContaining({
        ordinal: 0,
        round: 1,
        simMinute: 600,
        authorLabel: expect.any(String),
      }),
    ]);
    expect(
      errorOf(await post(draft({ events: [{ ...EVENT, day: 12 }] })), 400, "VALIDATION"),
    ).toMatchObject({
      message: "Day 12 is outside Day 1–8.",
      details: { reason: "event_outside_schedule" },
    });
    expect(
      errorOf(
        await post(draft({ events: [{ ...EVENT, platform: "forum", communitySlug: "nowhere" }] })),
        400,
        "VALIDATION",
      ).details,
    ).toMatchObject({ reason: "unknown_community" });
    expect(
      errorOf(
        await post(draft({ events: [{ ...EVENT, authorKind: "named_actor" }] })),
        400,
        "VALIDATION",
      ).details,
    ).toMatchObject({ reason: "unknown_author" });
  });

  it("uses the template's default events when none are given and resolves their named authors", async () => {
    holdJobs();
    const withoutEvents = { worldId, variant: { label: "$219", variables: { price: 219 } } };
    const created = dataOf<CreateRunGroupResult>(await post(withoutEvents), 201);
    const events = await (await getRepositories()).runEvents.listByGroup(created.runGroup.id);
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((event) => event.authorLabel.length > 0)).toBe(true);
  });

  it.each([
    [{ config: { replicas: 9 } }, "MAX_REPLICAS"],
    [{ config: { maxActivePerRound: 121 } }, "MAX_ACTIVE_PER_ROUND"],
    [{ config: { schedule: { kind: "custom", hours: new Array(31).fill(12) } } }, "MAX_ROUNDS"],
    [{ config: { schedule: { kind: "custom", hours: [49] } } }, "MAX_ROUND_HOURS"],
    [{ events: new Array(25).fill(EVENT) }, "MAX_EVENTS"],
    [{ config: { maxCostUsd: 2.5 } }, "MAX_REPLICA_COST_USD"],
    [{ config: { maxGroupCostUsd: 11 } }, "MAX_RUN_GROUP_COST_USD"],
    [{ config: { maxCostUsd: 0.01, maxGroupCostUsd: 0.01 } }, "group_cost_cap"],
  ])("returns 422 LIMIT_EXCEEDED for %j", async (overrides, limit) => {
    holdJobs();
    expect(errorOf(await post(draft(overrides)), 422, "LIMIT_EXCEEDED").details).toMatchObject({
      limit,
    });
  });

  it("rejects unknown models (400), unready (409) and unknown worlds (404), and replays requestIds", async () => {
    holdJobs();
    const issues = errorOf(
      await post(draft({ config: { models: { agent: "gpt-unknown" } } })),
      400,
      "VALIDATION",
    ).details as { issues: { path: string }[] };
    expect(issues.issues[0]?.path).toBe("config.models.agent");
    const queued = dataOf<{ world: { id: string } }>(
      await call(createWorldRoute, "", { params: { id: scenarioId }, json: { size: 20 } }),
      201,
    ).world.id;
    expect(errorOf(await post(draft({ worldId: queued })), 409, "CONFLICT").details).toMatchObject({
      reason: "world_not_ready",
    });
    errorOf(
      await post(draft({ worldId: "0192f1c4-0000-7000-8000-000000000999" })),
      404,
      "NOT_FOUND",
    );
    const requestId = "0192f1c4-0000-7000-8000-00000000cafe";
    const first = dataOf<CreateRunGroupResult>(await post({ ...draft(), requestId }), 201);
    expect(
      dataOf(await post({ ...draft({ variant: { label: "other" } }), requestId })),
    ).toMatchObject({ replayed: true, runGroup: { id: first.runGroup.id } });
  });

  it("answers 503 and marks the group failed when the start event cannot be enqueued", async () => {
    vi.spyOn(getJobDriver(), "enqueue").mockRejectedValue(new Error("queue down"));
    errorOf(await post(draft({ variant: { label: "doomed" } })), 503, "INTERNAL");
    const groups = await (await getRepositories()).runGroups.listByScenario(scenarioId);
    expect(groups.find((group) => group.label === "doomed")).toMatchObject({
      status: "failed",
      error: { code: "job_enqueue_failed" },
    });
  });
});

describe("POST /api/run-groups/estimate (R15)", () => {
  it("estimates without writing and turns cap and replica problems into warnings", async () => {
    const before = (await (await getRepositories()).runGroups.listByScenario(scenarioId)).length;
    const result = dataOf<{ estimate: { usd: { group: number } }; warnings: string[] }>(
      await call(estimateRoute, "", {
        json: draft({ config: { replicas: 1, maxCostUsd: 0.01, maxGroupCostUsd: 0.01 } }),
      }),
    );
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Fewer than 3 replicas"),
        expect.stringContaining("above the group cap"),
      ]),
    );
    expect((await (await getRepositories()).runGroups.listByScenario(scenarioId)).length).toBe(
      before,
    );
    errorOf(
      await call(estimateRoute, "", {
        json: { ...draft(), requestId: "0192f1c4-0000-7000-8000-00000000cafe" },
      }),
      400,
      "VALIDATION",
    );
  });

  it("estimates without a world from { agents, replicas, schedule } (addendum G8)", async () => {
    const result = dataOf<{
      estimate: { usd: { group: number; perReplica: number } };
      warnings: string[];
    }>(
      await call(estimateRoute, "", {
        json: { agents: 40, replicas: 1, schedule: { kind: "custom", hours: [12, 12] } },
      }),
    );
    expect(result.estimate.usd.group).toBeGreaterThan(0);
    expect(result.estimate.usd.group).toBeCloseTo(result.estimate.usd.perReplica, 6);
    expect(result.warnings).toEqual([expect.stringContaining("Fewer than 3 replicas")]);
    expect(
      errorOf(await call(estimateRoute, "", { json: { agents: 400 } }), 422, "LIMIT_EXCEEDED")
        .details,
    ).toMatchObject({ limit: "MAX_AGENTS" });
    errorOf(await call(estimateRoute, "", { json: { agents: 10 } }), 400, "VALIDATION");
  });
});
