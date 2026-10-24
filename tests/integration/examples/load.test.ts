// tests/integration/examples/load.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { exampleRunGroups, exampleSeed, loadExample, loadExamples } from "@/lib/engine/examples/load";
import type { ExampleScenario } from "@/lib/engine/schemas";
import { EXAMPLES } from "@/lib/templates";
import { ValidationError } from "@/lib/utils/errors";

import { buildWorld, extractKnowledge } from "../helpers/engine-factories";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

function example(index: number): ExampleScenario {
  const def = EXAMPLES[index];
  if (!def) throw new Error(`no example ${index}`);
  return def;
}

describe("built-in examples (ENGINE §3.5, FR-EX-01…05)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("loads an example with its settings and seeds once, then returns the same row", async () => {
    const def = example(0);
    const first = await loadExample(t.ctx, def.key);
    const again = await loadExample(t.ctx, def.key);
    expect([first.created, again.created, again.scenario.id]).toEqual([true, false, first.scenario.id]);
    expect(first.scenario).toMatchObject({
      title: def.title, question: def.question, template: def.template, subjectHint: def.subject.name, exampleKey: def.key, seed: exampleSeed(def.key),
      settings: { populationSize: 80, segmentSource: "library", libraryShares: def.segmentMix, defaultReportTemplate: def.reportTemplate, defaultPreset: def.preset },
    });
    expect((await t.ctx.repos.seeds.listByScenario(first.scenario.id)).map((s) => [s.kind, s.title])).toEqual(def.seeds.map((s) => ["text", s.title]));
    await expect(loadExample(t.ctx, "ex9-nope")).rejects.toBeInstanceOf(ValidationError);
  });

  it("loads every example idempotently, each with its own fixed seed (FR-EX-05)", async () => {
    const all = await loadExamples(t.ctx);
    expect([all.scenarioIds.length, all.created, (await loadExamples(t.ctx)).created]).toEqual([EXAMPLES.length, EXAMPLES.length - 1, 0]);
    expect(new Set(EXAMPLES.map((e) => exampleSeed(e.key))).size).toBe(EXAMPLES.length);
    expect(EXAMPLES.every((e) => exampleSeed(e.key) >= 0 && exampleSeed(e.key) < 2 ** 31 - 8)).toBe(true);
  });

  it("builds a library world with the example's mix and skeptic, and drafts one run group per variant", async () => {
    const def = example(1); // example 2 marks COMP as its skeptical segment (ENGINE §3.5)
    const { scenario } = await loadExample(t.ctx, def.key);
    await extractKnowledge(t.ctx, scenario.id);
    const world = await buildWorld(t.ctx, scenario.id, { size: 20, seed: 11 });
    if (!world.spec) throw new Error("world has no spec");
    const spec = world.spec;
    for (const [id, pct] of Object.entries(def.segmentMix)) expect(spec.segments.find((s) => s.id === id)?.share).toBeCloseTo((pct ?? 0) / 100, 3);
    expect(spec.segments.find((s) => s.id === def.skeptic?.segmentId)).toMatchObject({ isSkeptic: true, baseline: { sentiment: def.skeptic?.baselineSentiment } });
    const drafts = exampleRunGroups(def.key, spec);
    expect(drafts.map((d) => [d.label, d.variables, d.preset])).toEqual(def.variants.map((v) => [v.label, v.variables, def.preset]));
    for (const [i, draft] of drafts.entries()) {
      expect(draft.events.map((e) => e.title)).toEqual(def.events.map((e) => e.title));
      expect(draft.events.flatMap((e) => Object.entries(e.variables)).every(([k, v]) => def.variants[i]?.variables[k] === v)).toBe(true);
    }
  });
});
