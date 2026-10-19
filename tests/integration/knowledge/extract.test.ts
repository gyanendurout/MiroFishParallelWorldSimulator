// tests/integration/knowledge/extract.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { failExtraction } from "@/lib/engine/knowledge/extract";

import { createTestEngine, TEST_CLOCK_ISO, type TestEngine } from "../helpers/test-context";
import { extractKnowledge, seedScenario, TEST_SEED_TEXT } from "../helpers/engine-factories";

describe("extract-knowledge steps in mock mode", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("yields entities, relations and facts with provenance and marks the scenario ready", async () => {
    const { scenario, seed } = await seedScenario(t.ctx);
    const summary = await extractKnowledge(t.ctx, scenario.id);
    expect(summary.chunks).toBe(1);
    const after = await t.ctx.repos.scenarios.findById(scenario.id);
    expect(after).toMatchObject({ status: "ready", knowledgeStale: false });
    const entities = await t.ctx.repos.knowledge.listEntities(scenario.id, { limit: 100 });
    expect(entities.map((e) => e.name)).toEqual(
      expect.arrayContaining(["Kestrel Apex Foam", "Leader Flagship", "USA Pickleball"]),
    );
    for (const e of entities) {
      expect(e.sourceRefs[0]?.seedDocumentId).toBe(seed.id);
      expect([e.model, e.promptVersion]).toEqual(["mock", "kg-extract@1"]);
    }
    const facts = await t.ctx.repos.knowledge.listFacts(scenario.id, 40);
    expect(facts.length).toBeGreaterThan(0);
    for (const f of facts)
      expect(TEST_SEED_TEXT.replace(/\s+/g, " ")).toContain(f.quote.replace(/\s+/g, " "));
    expect(after?.knowledgeStats).toMatchObject({
      documents: 1,
      chunks: 1,
      entities: entities.length,
      facts: facts.length,
      costUsd: 0,
    });
    expect(await t.ctx.repos.knowledge.listStaging(scenario.id)).toEqual([]);
    const events = await t.ctx.repos.jobEvents.list({
      refType: "scenario",
      refId: scenario.id,
      limit: 20,
    });
    expect(events.filter((e) => e.code === "scenario.status").map((e) => e.data)).toEqual([
      { from: "draft", to: "ingesting" },
      { from: "ingesting", to: "ready" },
    ]);
  });

  it("re-extraction replaces the graph without duplicates", async () => {
    const { scenario } = await seedScenario(t.ctx);
    await extractKnowledge(t.ctx, scenario.id);
    const first = (await t.ctx.repos.knowledge.listEntities(scenario.id, { limit: 100 })).map(
      (e) => e.name,
    );
    await extractKnowledge(t.ctx, scenario.id);
    expect(
      (await t.ctx.repos.knowledge.listEntities(scenario.id, { limit: 100 })).map((e) => e.name),
    ).toEqual(first);
  });

  it("asks the analyst about near-duplicate names and merges the pairs it confirms", async () => {
    const seedText = [
      "Kestrel Paddle costs $249 at launch.",
      "Kestrel Paddle ships with a $10 cover.",
      "Kestrel Paddles cost $249 each.",
      "Kestrel Paddles sell for $249 online.",
    ].join("\n\n");
    const { scenario } = await seedScenario(t.ctx, { seedText });
    const summary = await extractKnowledge(t.ctx, scenario.id);
    expect(summary).toMatchObject({ entities: 1, relations: 0, mergedByModel: 1 });
    const entities = await t.ctx.repos.knowledge.listEntities(scenario.id, { limit: 10 });
    expect(entities).toEqual([
      expect.objectContaining({
        name: "Kestrel Paddles",
        type: "product",
        aliases: ["Kestrel Paddle"],
        mentions: 2,
      }),
    ]);
    const mergeCalls = await t.ctx.repos.llmCalls.sumByRef({
      refType: "scenario",
      refId: scenario.id,
      stepPrefix: "merge-entities",
    });
    expect(mergeCalls.calls).toBe(1);
  });

  it("onFailure marks an ingesting scenario failed with ErrorInfo and leaves other statuses alone", async () => {
    const { scenario } = await seedScenario(t.ctx);
    const error = {
      code: "UPSTREAM_AI",
      message: "The model could not produce a valid kg_extract result.",
    };
    await failExtraction(t.ctx, { scenarioId: scenario.id, error });
    expect((await t.ctx.repos.scenarios.findById(scenario.id))?.status).toBe("draft");
    await t.ctx.repos.scenarios.transition(scenario.id, "ingesting", { error: null });
    await failExtraction(t.ctx, { scenarioId: scenario.id, error });
    expect(await t.ctx.repos.scenarios.findById(scenario.id)).toMatchObject({
      status: "failed",
      error: { ...error, at: TEST_CLOCK_ISO },
    });
  });
});
