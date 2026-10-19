// tests/integration/worlds/population-spec.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AiClient } from "@/lib/ai/types";
import { populationSpecStep } from "@/lib/engine/population/spec";

import { createTestEngine, type TestEngine } from "../helpers/test-context";
import { createWorldRow, scenarioWithKnowledge } from "../helpers/engine-factories";

describe("population-spec step (mock)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("builds a valid spec from the seeds, moves the world to building and stores its communities", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await createWorldRow(t.ctx, scenario.id, { size: 12, seed: 7 });
    const result = await populationSpecStep(t.ctx, { worldId: world.id, reuseSpec: false });
    expect(result.summary).toEqual({ segments: 5, communities: 3, actors: 4, agentBatches: 1 });
    const stored = await t.ctx.repos.worlds.findById(world.id);
    expect([
      stored?.status,
      stored?.spec?.subject.name,
      stored?.spec?.segments.some((s) => s.isSkeptic),
    ]).toEqual(["building", "Kestrel Apex Foam", true]);
    expect(stored?.promptVersions).toMatchObject({ populationSpec: "population-spec@1" });
    expect(
      (await t.ctx.repos.communities.listByWorld(world.id)).map((c) => c.slug).toSorted(),
    ).toEqual(["deals", "gear-talk", "general-chat"]);
  });

  it("re-imposes the library mix of example 1", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx, {
      settings: {
        segmentSource: "library",
        libraryShares: {
          NEW: 10,
          REG: 20,
          IMP: 25,
          COMP: 18,
          ENTH: 10,
          SENIOR: 7,
          VALUE: 7,
          GIFT: 3,
        },
      },
    });
    const world = await createWorldRow(t.ctx, scenario.id, {
      size: 80,
      seed: 7,
      specSource: "library",
    });
    await populationSpecStep(t.ctx, { worldId: world.id, reuseSpec: false });
    const spec = (await t.ctx.repos.worlds.findById(world.id))?.spec;
    expect(spec?.segments.map((s) => [s.id, s.share])).toEqual([
      ["NEW", 0.1],
      ["REG", 0.2],
      ["IMP", 0.25],
      ["COMP", 0.18],
      ["ENTH", 0.1],
      ["SENIOR", 0.07],
      ["VALUE", 0.07],
      ["GIFT", 0.03],
    ]);
    expect(spec?.segments.some((s) => s.isSkeptic)).toBe(true);
  });

  it("restores user segments (names and shares) around the analyst's fields and flags a skeptic", async () => {
    const userSegments = [
      {
        name: "Club regulars",
        share: 40,
        description: "Weekly club players who value durability.",
      },
      {
        name: "Tournament grinders",
        share: 30,
        description: "Sanctioned-play players who watch the rules.",
      },
      {
        name: "Deal hunters",
        share: 20,
        description: "Players who switch brands for a better price.",
      },
      {
        name: "Gift buyers",
        share: 10,
        description: "People buying a paddle as a present for a player.",
      },
    ];
    const scenario = await scenarioWithKnowledge(t.ctx, {
      settings: { segmentSource: "user", userSegments },
    });
    const world = await createWorldRow(t.ctx, scenario.id, {
      size: 40,
      seed: 7,
      specSource: "user",
    });
    const result = await populationSpecStep(t.ctx, { worldId: world.id, reuseSpec: false });
    const spec = (await t.ctx.repos.worlds.findById(world.id))?.spec;
    expect(spec?.segments.map((s) => [s.name, s.share])).toEqual(
      userSegments.map((u) => [u.name, u.share / 100]),
    );
    expect(spec?.segments.filter((s) => s.isSkeptic)).toHaveLength(1);
    expect(result.events.map((e) => e.code)).toEqual(["spec.repaired"]);
  });

  it("reuses a stored spec without a model call", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await createWorldRow(t.ctx, scenario.id, { size: 12, seed: 7 });
    await populationSpecStep(t.ctx, { worldId: world.id, reuseSpec: false });
    let calls = 0;
    const counting: AiClient = {
      provider: t.ctx.ai.provider,
      structured: (args) => ((calls += 1), t.ctx.ai.structured(args)),
    };
    await populationSpecStep({ ...t.ctx, ai: counting }, { worldId: world.id, reuseSpec: true });
    expect(calls).toBe(0);
  });
});
