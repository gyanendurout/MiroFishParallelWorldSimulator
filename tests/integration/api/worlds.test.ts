import { describe, expect, it, vi } from "vitest";

import { POST as createWorldRoute } from "@/app/api/scenarios/[id]/worlds/route";
import { GET } from "@/app/api/worlds/[id]/route";
import type { WorldPageDto } from "@/features/worlds/queries";
import { getRepositories } from "@/lib/db/repositories";
import type { WorldDto } from "@/lib/engine/schemas/dto";
import { getJobDriver } from "@/lib/jobs/driver";

import { holdJobs, setupApiDatabase } from "../helpers/api-db";
import { createScenario, readyScenario, readyWorld } from "../helpers/fixtures";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase();
const create = (scenarioId: string, json: Record<string, unknown>) =>
  call(createWorldRoute, "", { params: { id: scenarioId }, json });
const get = (
  id: string,
  query: Record<string, string | number> = {},
  headers: Record<string, string> = {},
) => call(GET, "", { params: { id }, query, headers });

describe("POST /api/scenarios/:id/worlds (R10)", () => {
  it("queues the first world with the scenario seed as lineage A, and the next as lineage B", async () => {
    const scenarioId = await readyScenario();
    const enqueue = holdJobs();
    const { world } = dataOf<{ world: WorldDto }>(await create(scenarioId, {}), 201);
    const seed = (await (await getRepositories()).scenarios.findById(scenarioId))?.seed;
    expect(world).toMatchObject({
      status: "queued",
      version: 1,
      targetSize: 80,
      seed,
      name: `World A v1 · seed ${seed}`,
      specSource: "generated",
    });
    expect(enqueue).toHaveBeenCalledWith({
      name: "world/build.requested",
      id: `world-build:${world.id}:1`,
      data: { scenarioId, worldId: world.id, reuseSpec: false },
    });
    expect(
      dataOf<{ world: WorldDto }>(await create(scenarioId, { preset: "quick" }), 201).world,
    ).toMatchObject({
      targetSize: 40,
      name: expect.stringMatching(/^World B v1 · seed \d+$/),
    });
  });

  it("enforces the agent cap (422) and minimum (400), needs a ready scenario (409) and replays requestIds", async () => {
    const scenarioId = await readyScenario();
    holdJobs();
    expect(
      errorOf(await create(scenarioId, { size: 301 }), 422, "LIMIT_EXCEEDED").details,
    ).toMatchObject({ limit: "MAX_AGENTS", max: 300 });
    errorOf(await create(scenarioId, { size: 10 }), 400, "VALIDATION");
    expect(
      errorOf(await create(await createScenario(), {}), 409, "CONFLICT").details,
    ).toMatchObject({ reason: "scenario_not_ready" });
    const requestId = "0192f1c4-0000-7000-8000-00000000beef";
    const first = dataOf<{ world: WorldDto }>(await create(scenarioId, { requestId }), 201);
    expect(dataOf(await create(scenarioId, { requestId, size: 50 }))).toMatchObject({
      replayed: true,
      world: { id: first.world.id },
    });
  });

  it("answers 503 and marks the world failed when the job cannot be enqueued", async () => {
    const scenarioId = await readyScenario();
    vi.spyOn(getJobDriver(), "enqueue").mockRejectedValue(new Error("queue down"));
    errorOf(await create(scenarioId, {}), 503, "INTERNAL");
    expect((await (await getRepositories()).worlds.listByScenario(scenarioId))[0]).toMatchObject({
      status: "failed",
      error: { code: "job_enqueue_failed" },
    });
  });
});

describe("GET /api/worlds/:id (R11)", () => {
  it("returns segments with sampled counts, communities and paged agents without prompts", async () => {
    const { worldId } = await readyWorld();
    const view = dataOf<WorldPageDto>(await get(worldId, { limit: 5 }));
    expect(view.world.status).toBe("ready");
    expect(view.segments.reduce((sum, segment) => sum + segment.sampledCount, 0)).toBeGreaterThan(
      0,
    );
    expect(view.communities.length).toBeGreaterThanOrEqual(3);
    expect(view.agents.items.map((agent) => agent.index)).toEqual([0, 1, 2, 3, 4]);
    const next = dataOf<WorldPageDto>(
      await get(worldId, { limit: 5, cursor: view.agents.nextCursor ?? "" }),
    );
    expect(next.agents.items[0]?.index).toBe(5);
    expect(JSON.stringify(view)).not.toContain("systemPrompt");
  });

  it("filters agents, returns one agent with its prompt, answers 304 and 404", async () => {
    const { worldId } = await readyWorld();
    const res = await get(worldId);
    const first = dataOf<WorldPageDto>(res).agents.items[0];
    const segment = dataOf<WorldPageDto>(await get(worldId, { segment: first?.segmentId ?? "" }))
      .agents.items;
    expect(segment.every((agent) => agent.segmentId === first?.segmentId)).toBe(true);
    const byName = dataOf<WorldPageDto>(await get(worldId, { q: first?.handle.slice(1, 5) ?? "" }));
    expect(byName.agents.items.length).toBeGreaterThan(0);
    const byTier = dataOf<WorldPageDto>(await get(worldId, { tier: first?.influenceTier ?? "" }));
    expect(byTier.agents.items.every((agent) => agent.influenceTier === first?.influenceTier)).toBe(
      true,
    );
    const detail = dataOf<{ agent: { systemPrompt: string } }>(
      await get(worldId, { agent: first?.id ?? "", includePrompt: 1 }),
    );
    expect(detail.agent.systemPrompt.length).toBeGreaterThanOrEqual(2048);
    expect(
      dataOf<{ agent: Record<string, unknown> }>(await get(worldId, { agent: first?.id ?? "" }))
        .agent,
    ).not.toHaveProperty("systemPrompt");
    expect(
      (await get(worldId, {}, { "if-none-match": res.headers.get("etag") ?? "" })).status,
    ).toBe(304);
    errorOf(await get("0192f1c4-0000-7000-8000-000000000999"), 404, "NOT_FOUND");
  });
});
