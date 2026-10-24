// tests/integration/repositories/staging.test.ts — knowledge staging of plan decision D4 (T2.1c)
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";

import { makeScenario } from "../helpers/factories";

describe("knowledge staging (D4)", () => {
  let t: TestDatabase;
  let repos: Repositories;
  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("stages per-chunk extractions idempotently and clears them", async () => {
    const scenario = await makeScenario(t.db);
    const seed = await repos.seeds.insert({
      scenarioId: scenario.id,
      kind: "text",
      title: "Notes",
      contentText: "Kestrel launches.",
    });
    const row = {
      scenarioId: scenario.id,
      seedDocumentId: seed.id,
      chunkIndex: 0,
      model: "mock",
      promptVersion: "kg-extract@1",
      extraction: { entities: [], relations: [], facts: [] },
    };
    await repos.knowledge.upsertStaging([row, { ...row, chunkIndex: 1 }]);
    await repos.knowledge.upsertStaging([{ ...row, model: "mock-2" }]);
    expect(
      (await repos.knowledge.listStaging(scenario.id)).map((r) => [r.chunkIndex, r.model]),
    ).toEqual([
      [0, "mock-2"],
      [1, "mock"],
    ]);
    await repos.knowledge.clearStaging(scenario.id);
    expect(await repos.knowledge.listStaging(scenario.id)).toEqual([]);
  });
});
