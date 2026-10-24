import { describe, expect, it } from "vitest";

import { GET, POST } from "@/app/api/scenarios/route";
import { getDb } from "@/lib/db/client";
import { getRepositories } from "@/lib/db/repositories";
import type { ScenarioDto, ScenarioSummaryDto } from "@/lib/engine/schemas/dto";
import type { Page } from "@/lib/utils/pagination";

import { setupApiDatabase } from "../helpers/api-db";
import { makeRunGroup, makeScenario, makeWorld } from "../helpers/factories";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase();
const QUESTION = "How will the pickleball community react to our new foam paddle at $219?";
const create = (json: Record<string, unknown>) => call(POST, "/api/scenarios", { json });
type Issues = { issues: { path: string }[] };

describe("POST /api/scenarios (R1)", () => {
  it("creates a draft with the template's settings and a seed below 2^31 - 8", async () => {
    const res = await create({ question: QUESTION, template: "launch_pricing" });
    const { scenario } = dataOf<{ scenario: ScenarioDto }>(res, 201);
    expect(scenario).toMatchObject({
      title: QUESTION,
      status: "draft",
      template: "launch_pricing",
      knowledgeStale: false,
      costUsd: 0,
      counts: { seeds: 0, worlds: 0, runGroups: 0, reports: 0, interviews: 0 },
      settings: { defaultReportTemplate: "launch_pricing_memo", populationSize: 80 },
    });
    expect(scenario.seed).toBeGreaterThanOrEqual(0);
    expect(scenario.seed).toBeLessThan(2 ** 31 - 8);
    const events = await (
      await getRepositories()
    ).jobEvents.list({
      refType: "scenario",
      refId: scenario.id,
      limit: 10,
    });
    expect(events.map((event) => event.code)).toContain("scenario.created");
  });

  it("accepts an explicit seed and merges settings over the template defaults (G6, PatchSchema)", async () => {
    const res = await create({
      question: QUESTION,
      template: "launch_pricing",
      seed: 42,
      settings: { populationSize: 120 },
    });
    const { scenario } = dataOf<{ scenario: ScenarioDto }>(res, 201);
    expect(scenario.seed).toBe(42);
    expect(scenario.settings).toMatchObject({
      populationSize: 120,
      defaultReportTemplate: "launch_pricing_memo",
    });
  });

  it("rejects unknown settings keys, out-of-range seeds and invalid merged settings", async () => {
    const unknownKey = await create({
      question: QUESTION,
      template: "custom",
      settings: { nope: 1 },
    });
    errorOf(unknownKey, 400, "VALIDATION");
    errorOf(
      await create({ question: QUESTION, template: "custom", seed: 2 ** 31 - 8 }),
      400,
      "VALIDATION",
    );
    const merged = await create({
      question: QUESTION,
      template: "custom",
      settings: { segmentSource: "user" },
    });
    expect((errorOf(merged, 400, "VALIDATION").details as Issues).issues[0]?.path).toBe(
      "userSegments",
    );
  });

  it("replays a repeated requestId with 200 and the original row, also when two requests race", async () => {
    const json = {
      requestId: "0192f1c4-0000-7000-8000-00000000abcd",
      question: QUESTION,
      template: "launch_pricing",
    };
    const [a, b] = await Promise.all([create(json), create(json)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    const replay = dataOf<{ scenario: ScenarioDto; replayed: boolean }>(
      await create({ ...json, question: `${QUESTION} edited` }),
    );
    expect([replay.replayed, replay.scenario.question]).toEqual([true, QUESTION]);
  });

  it("returns VALIDATION issues for a short question and an unknown template", async () => {
    const error = errorOf(
      await create({ question: "too short", template: "nope" }),
      400,
      "VALIDATION",
    );
    expect((error.details as Issues).issues.map((issue) => issue.path).sort()).toEqual([
      "question",
      "template",
    ]);
  });

  it("titles a long question with its first 80 characters at a word boundary", async () => {
    const long = `${QUESTION} And what if a rival answers with a cheaper paddle in the same week?`;
    const { scenario } = dataOf<{ scenario: ScenarioDto }>(
      await create({ question: long, template: "custom" }),
      201,
    );
    expect(scenario.title.length).toBeLessThanOrEqual(80);
    expect(scenario.title.endsWith("…")).toBe(true);
  });
});

describe("GET /api/scenarios (R2)", () => {
  it("pages by updated_at desc with an opaque cursor and filters by template", async () => {
    for (const n of [1, 2, 3]) {
      await create({ question: `${QUESTION} (${n})`, template: n === 2 ? "pr_crisis" : "custom" });
    }
    const first = dataOf<Page<ScenarioSummaryDto>>(
      await call(GET, "/api/scenarios", { query: { limit: 2 } }),
    );
    expect(first.items.map((s) => s.question)).toEqual([`${QUESTION} (3)`, `${QUESTION} (2)`]);
    const second = dataOf<Page<ScenarioSummaryDto>>(
      await call(GET, "/api/scenarios", { query: { limit: 2, cursor: first.nextCursor ?? "" } }),
    );
    expect([second.items.map((s) => s.question), second.nextCursor]).toEqual([
      [`${QUESTION} (1)`],
      null,
    ]);
    const crisis = dataOf<Page<ScenarioSummaryDto>>(
      await call(GET, "/api/scenarios", { query: { template: "pr_crisis" } }),
    );
    expect(crisis.items).toEqual([
      expect.objectContaining({
        lastRunGroup: null,
        runGroupCount: 0,
        lastRunAt: null,
        worldStatus: null,
        costUsd: 0,
        totalCostUsd: 0,
      }),
    ]);
  });

  it("reports the newest world, run-group activity and the ledger cost (G9)", async () => {
    const db = await getDb();
    const scenario = await makeScenario(db);
    const world = await makeWorld(db, scenario.id);
    const { group } = await makeRunGroup(db, scenario.id, world.id, 1);
    const repos = await getRepositories();
    await repos.llmCalls.insertMany([
      {
        scenarioId: scenario.id,
        refType: "scenario",
        refId: scenario.id,
        role: "analyst",
        purpose: "kg_extract",
        provider: "anthropic",
        model: "claude-sonnet-5-5",
        promptVersion: "kg@1",
        status: "ok",
        costUsd: 0.25,
      },
    ]);
    const page = dataOf<Page<ScenarioSummaryDto>>(await call(GET, "/api/scenarios"));
    expect(page.items[0]).toMatchObject({
      id: scenario.id,
      worldStatus: world.status,
      runGroupCount: 1,
      lastRunAt: group.createdAt.toISOString(),
      lastRunGroup: { id: group.id, label: group.label, status: group.status, completedAt: null },
      costUsd: 0.25,
      totalCostUsd: 0.25,
    });
  });

  it("rejects a bad cursor and an out-of-range limit", async () => {
    const bad = errorOf(
      await call(GET, "/api/scenarios", { query: { cursor: "zzz" } }),
      400,
      "VALIDATION",
    );
    expect(bad.details).toEqual({ reason: "bad_cursor" });
    errorOf(await call(GET, "/api/scenarios", { query: { limit: 201 } }), 400, "VALIDATION");
  });
});
