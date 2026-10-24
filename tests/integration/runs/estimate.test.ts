import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { estimateFromTiers, estimateRunGroup, estimateRunGroupForSize, tierCountsOf } from "@/lib/engine/runs/estimate";

import { buildWorld, createWorldRow, scenarioWithKnowledge } from "../helpers/engine-factories";
import { RUN_CONFIG } from "../helpers/factories";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("estimateRunGroup on a built world", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("uses the world's tier counts and agent count, and the scenario's report template", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await buildWorld(t.ctx, scenario.id, { size: 12, seed: 7 });
    const agents = await t.ctx.repos.agents.listByWorld(world.id);
    const e = await estimateRunGroup(t.ctx, { worldId: world.id, config: RUN_CONFIG });
    expect(e).toEqual(estimateFromTiers({ tiers: tierCountsOf(agents), agentsInWorld: agents.length, config: RUN_CONFIG, sections: 12, maxConcurrentRuns: 3, at: t.ctx.clock.now() }));
  });

  it("falls back to the no-world form (target size, scenario template) when no agents exist yet", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await createWorldRow(t.ctx, scenario.id, { size: 30, seed: 3 });
    const e = await estimateRunGroup(t.ctx, { worldId: world.id, config: RUN_CONFIG });
    const template = scenario.settings.defaultReportTemplate;
    expect(e).toEqual(estimateRunGroupForSize({ agents: 30, config: RUN_CONFIG, reportTemplate: template, maxConcurrentRuns: 3, at: t.ctx.clock.now() }));
  });
});
