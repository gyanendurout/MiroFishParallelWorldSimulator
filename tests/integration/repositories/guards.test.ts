import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type AgentQuery, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import type { JobRefType } from "@/lib/engine/schemas/enums";
import { NotFoundError, ValidationError } from "@/lib/utils/errors";
import { newId } from "@/lib/utils/ids";

import { NOW, agentRow, makeRunFixture, makeScenario } from "../helpers/factories";

type Fixture = Awaited<ReturnType<typeof makeRunFixture>>;

const panelRow = ({ scenario, group, runs }: Fixture) => ({
  scenarioId: scenario.id,
  runGroupId: group.id,
  runId: runs[0]?.id ?? "",
  kind: "panel" as const,
  status: "queued" as const,
  title: "Price panel",
  promptVersion: "panel-answer@1",
  seed: 1000,
});

/** A queued report and a queued panel on the run group of the fixture. */
async function reportAndPanel(repos: Repositories, fixture: Fixture) {
  const report = await repos.reports.insert({
    scenarioId: fixture.scenario.id,
    runGroupId: fixture.group.id,
    template: "market_pulse",
    title: "Market pulse",
    isMock: true,
    promptVersion: "report-section@1",
    seed: 1000,
  });
  const panel = await repos.interviews.insert(panelRow(fixture));
  return { report, panel };
}

describe("repository state guards, lookups and filters", () => {
  let t: TestDatabase;
  let repos: Repositories;

  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("repeats a transition as a no-op without a second status event, as a retried step does", async () => {
    // Arrange
    const fixture = await makeRunFixture(t.db);
    const runId = fixture.runs[0]?.id ?? "";
    const { report, panel } = await reportAndPanel(repos, fixture);
    const { scenario, world } = fixture;
    const transitions: readonly (readonly [JobRefType, string, () => Promise<unknown>])[] = [
      ["scenario", scenario.id, () => repos.scenarios.transition(scenario.id, "ingesting")],
      ["world", world.id, () => repos.worlds.transition(world.id, "building")],
      ["run", runId, () => repos.runs.transition(runId, "running")],
      ["report", report.id, () => repos.reports.transition(report.id, "generating")],
      ["interview", panel.id, () => repos.interviews.transition(panel.id, "running")],
    ];

    // Act
    for (const [, , move] of transitions) {
      await move();
      await move();
    }

    // Assert
    for (const [refType, refId] of transitions) {
      const events = await repos.jobEvents.list({ refType, refId, limit: 10 });
      expect(events.filter((e) => e.code === `${refType}.status`)).toHaveLength(1);
    }
  });

  it("answers NOT_FOUND for transitions, guards and appends on an unknown id", async () => {
    const id = newId();
    const calls: readonly (() => Promise<unknown>)[] = [
      () => repos.scenarios.transition(id, "ingesting"),
      () => repos.worlds.transition(id, "building"),
      () => repos.worlds.clearPopulation(id),
      () => repos.runs.transition(id, "running"),
      () => repos.runs.update(id, { digest: "d" }),
      () => repos.runs.mergeProgress(id, { message: "late" }, NOW),
      () => repos.runs.isCancelRequested(id),
      () => repos.runRounds.update(id, 1, { plannedBatches: 1 }),
      () => repos.reports.transition(id, "generating"),
      () => repos.interviews.transition(id, "running"),
      () => repos.interviews.appendTurns(id, []),
    ];

    for (const call of calls) await expect(call()).rejects.toBeInstanceOf(NotFoundError);
  });

  it("filters scenarios by status and template, and agents by segment, tier and index", async () => {
    // Arrange: agents alternate REG (even index) and VALUE (odd index).
    await makeScenario(t.db, { template: "pr_crisis" });
    const { scenario, world } = await makeRunFixture(t.db, { agents: 0 });
    await repos.scenarios.transition(scenario.id, "ingesting");
    const tiers = ["lurker", "heavy", "regular", "heavy", "lurker", "regular"] as const;
    await repos.agents.upsertMany(
      tiers.map((activityTier, index) => agentRow(world.id, index, { activityTier })),
    );
    const indexes = async (query: AgentQuery) =>
      (await repos.agents.listByWorld(world.id, query)).map((agent) => agent.index);

    // Act
    const ingesting = await repos.scenarios.list({ limit: 10, status: "ingesting" });
    const crises = await repos.scenarios.list({ limit: 10, template: "pr_crisis" });

    // Assert
    expect(ingesting.map((s) => s.id)).toEqual([scenario.id]);
    expect(crises.map((s) => s.template)).toEqual(["pr_crisis"]);
    expect(await indexes({ segmentId: "REG" })).toEqual([0, 2, 4]);
    expect(await indexes({ activityTier: "heavy" })).toEqual([1, 3]);
    expect(await indexes({ afterIndex: 1, limit: 2 })).toEqual([2, 3]);
    expect(await indexes({ segmentId: "VALUE", activityTier: "regular" })).toEqual([5]);
  });

  it("refuses report, interview and world documents that fail their schemas on write", async () => {
    const fixture = await makeRunFixture(t.db);
    const { report, panel } = await reportAndPanel(repos, fixture);
    const bad = { bogus: true } as never;
    const writes: readonly (() => Promise<unknown>)[] = [
      () => repos.reports.update(report.id, { predictions: [bad] }),
      () => repos.reports.update(report.id, { verdict: bad }),
      () => repos.reports.update(report.id, { bottomLine: bad }),
      () => repos.reports.update(report.id, { evidencePack: bad }),
      () => repos.reports.update(report.id, { audit: bad }),
      () => repos.reports.update(report.id, { progress: bad }),
      () => repos.interviews.insert({ ...panelRow(fixture), panel: bad }),
      () => repos.interviews.update(panel.id, { answers: [bad] }),
      () => repos.interviews.update(panel.id, { results: bad }),
      () => repos.worlds.update(fixture.world.id, { spec: bad }),
      () => repos.worlds.update(fixture.world.id, { stats: bad }),
    ];

    for (const write of writes) await expect(write()).rejects.toBeInstanceOf(ValidationError);
    expect(await repos.reports.findById(report.id)).toMatchObject({ verdict: null, audit: null });
  });

  it("lists round ranges open at either end and patches a round without moving its status", async () => {
    const { runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    await repos.runRounds.insertPending(
      runId,
      [0, 1, 2].map((round) => ({ round, simStartMinute: 540 + 720 * round, hours: 12 })),
    );
    const rounds = async (range?: { readonly from?: number; readonly to?: number }) =>
      (await repos.runRounds.listRange(runId, range)).map((r) => r.round);

    const patched = await repos.runRounds.update(runId, 1, { plannedBatches: 2 });

    expect(patched).toMatchObject({ status: "pending", plannedBatches: 2 });
    expect(await rounds()).toEqual([0, 1, 2]);
    expect(await rounds({ from: 1 })).toEqual([1, 2]);
    expect(await rounds({ to: 1 })).toEqual([0, 1]);
  });

  it("returns the initial follow graph of a world plus the follows of one run only", async () => {
    // Arrange
    const { world, runs, agents } = await makeRunFixture(t.db);
    const [runA, runB] = runs.map((r) => r.id);
    const [a0, a1, a2] = agents.map((a) => a.id);
    if (!runA || !runB || !a0 || !a1 || !a2) throw new Error("fixture missing");
    const simulated = { worldId: world.id, origin: "simulated" as const };
    await repos.agents.insertFollows([
      { worldId: world.id, runId: null, followerId: a0, followeeId: a1, origin: "initial" },
      { ...simulated, runId: runA, followerId: a1, followeeId: a2, round: 2 },
      { ...simulated, runId: runB, followerId: a2, followeeId: a0, round: 1 },
    ]);
    const pairs = async (runId?: string) =>
      (await repos.agents.listFollows(world.id, runId)).map((f) => [f.followerId, f.followeeId]);

    // Act
    const initial = await pairs();
    const inRunA = await pairs(runA);

    // Assert
    expect(initial).toEqual([[a0, a1]]);
    expect(inRunA).toEqual([
      [a0, a1],
      [a1, a2],
    ]);
  });
});
