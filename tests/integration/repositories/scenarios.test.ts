import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import {
  ConflictError,
  InvalidStateError,
  LimitExceededError,
  ValidationError,
} from "@/lib/utils/errors";
import { newId } from "@/lib/utils/ids";

import { NOW, makeRunFixture, makeScenario } from "../helpers/factories";

const LIMITS = { maxSeeds: 2, maxSeedChars: 40 };

describe("scenario, seed and knowledge repositories", () => {
  let t: TestDatabase;
  let repos: Repositories;

  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("creates a draft scenario with default settings and reads it back", async () => {
    const created = await makeScenario(t.db);

    const read = await repos.scenarios.findById(created.id);

    expect(read).toMatchObject({
      status: "draft",
      template: "launch_pricing",
      settings: { populationSize: 80, segmentSource: "seeds" },
    });
    expect(
      await repos.scenarios.findByRequestId("0192f1b4-0000-7000-8000-000000000000"),
    ).toBeNull();
  });

  it("moves through the state machine and logs each change", async () => {
    const scenario = await makeScenario(t.db);

    await repos.scenarios.transition(scenario.id, "ingesting");
    const ready = await repos.scenarios.transition(scenario.id, "ready", {
      knowledgeStale: false,
    });
    const events = await repos.jobEvents.list({
      refType: "scenario",
      refId: scenario.id,
      limit: 10,
    });

    expect(ready.status).toBe("ready");
    expect(events.map((e) => [e.code, e.data])).toEqual([
      ["scenario.status", { from: "draft", to: "ingesting" }],
      ["scenario.status", { from: "ingesting", to: "ready" }],
    ]);
  });

  it("refuses an invalid transition", async () => {
    const scenario = await makeScenario(t.db);

    await expect(repos.scenarios.transition(scenario.id, "ready")).rejects.toBeInstanceOf(
      InvalidStateError,
    );
  });

  it("lists scenarios newest first with a keyset cursor", async () => {
    const first = await makeScenario(t.db, { title: "First" });
    await makeScenario(t.db, { title: "Second" });
    await repos.scenarios.update(first.id, { title: "First, edited" });

    const page1 = await repos.scenarios.list({ limit: 1 });
    const last = page1[0];
    const page2 = last
      ? await repos.scenarios.list({
          limit: 5,
          after: { updatedAt: last.updatedAt, id: last.id },
        })
      : [];

    expect(page1.map((s) => s.title)).toEqual(["First, edited"]);
    expect(page2.map((s) => s.title)).toEqual(["Second"]);
  });

  it("keeps the keyset cursor exact when timestamps carry sub-millisecond digits", async () => {
    const a = await makeScenario(t.db, { title: "A" });
    const b = await makeScenario(t.db, { title: "B" });
    // Same millisecond, different microseconds: a JS Date cursor would skip the second row.
    await t.client.exec(
      `update scenarios set updated_at = '2026-10-18 09:00:00.123456+00' where id = '${a.id}';
       update scenarios set updated_at = '2026-10-18 09:00:00.123200+00' where id = '${b.id}';`,
    );

    const page1 = await repos.scenarios.list({ limit: 1 });
    const cursor = page1[0];
    const page2 = cursor
      ? await repos.scenarios.list({
          limit: 5,
          after: { updatedAt: cursor.updatedAt, id: cursor.id },
        })
      : [];

    expect([...page1, ...page2].map((s) => s.title).toSorted()).toEqual(["A", "B"]);
    expect(cursor?.updatedAt.toISOString()).toBe("2026-10-18T09:00:00.123Z");
  });

  it("rejects JSONB that fails its schema on write with VALIDATION", async () => {
    const { runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";

    await expect(makeScenario(t.db, { settings: { populationSize: -5 } })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(repos.runs.mergeProgress(runId, { round: -1 }, NOW)).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect((await repos.runs.findById(runId))?.progress.version).toBe(0);
  });

  it("stores seed text with derived stats and enforces duplicates and caps", async () => {
    const { id } = await makeScenario(t.db);
    const seed = {
      scenarioId: id,
      kind: "text" as const,
      title: "Facts",
      contentText: "Kestrel launches Apex.",
    };

    const saved = await repos.seeds.insertChecked(seed, LIMITS);

    expect(saved).toMatchObject({ charCount: 22, wordCount: 3, tokenEstimate: 6 });
    expect(saved.contentHash).toMatch(/^[0-9a-f]{64}$/);
    await expect(repos.seeds.insertChecked(seed, LIMITS)).rejects.toBeInstanceOf(ConflictError);
    await expect(
      repos.seeds.insertChecked({ ...seed, contentText: "x".repeat(30) }, LIMITS),
    ).rejects.toBeInstanceOf(LimitExceededError);
  });

  it("replaces the knowledge graph in one transaction and lists by salience", async () => {
    const { id } = await makeScenario(t.db);
    const doc = await repos.seeds.insertChecked(
      { scenarioId: id, kind: "text", title: "F", contentText: "Apex facts." },
      LIMITS,
    );
    const entity = (name: string, salience: number) => ({
      id: newId(),
      name,
      normalizedName: name.toLowerCase(),
      type: "product" as const,
      salience,
      model: "mock",
      promptVersion: "kg-extract@1",
      sourceRefs: [{ seedDocumentId: doc.id, chunkIndex: 0, quote: "Apex facts." }],
    });
    const [apex, rival] = [entity("Apex", 2), entity("Rival", 1)];

    await repos.knowledge.replace(id, {
      entities: [rival, apex],
      relations: [{ sourceEntityId: apex.id, targetEntityId: rival.id, type: "competes_with" }],
      facts: [
        {
          statement: "Apex costs $249.",
          entityIds: [apex.id],
          seedDocumentId: doc.id,
          chunkIndex: 0,
          quote: "Apex facts.",
          confidence: 0.7,
          salience: 1.4,
        },
      ],
    });
    await repos.seeds.remove(doc.id);

    expect((await repos.knowledge.listEntities(id, { limit: 10 })).map((e) => e.name)).toEqual([
      "Apex",
      "Rival",
    ]);
    expect(await repos.knowledge.listRelations(id)).toHaveLength(1);
    expect((await repos.knowledge.listFacts(id, 10))[0]?.seedDocumentId).toBeNull();
  });
});
