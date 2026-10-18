import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import {
  JobCancelledError,
  assertNotCancelled,
  createProgressReporter,
  isStalled,
  runInStep,
} from "@/lib/jobs/progress";
import type { JobSubject } from "@/lib/jobs/driver";
import { NotFoundError } from "@/lib/utils/errors";
import { newId } from "@/lib/utils/ids";

import { NOW, makeRunFixture } from "../helpers/factories";

describe("progress reporter and step guards (ARCHITECTURE.md section 7.2)", () => {
  let t: TestDatabase;
  let repos: Repositories;
  const reporter = (subject: JobSubject) =>
    createProgressReporter({ getDb: async () => t.db, subject, logLevel: "info", now: () => NOW });

  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("writes JobProgress for scenarios, worlds, reports and interviews in working states", async () => {
    const { scenario, world, group, runs } = await makeRunFixture(t.db);
    await repos.scenarios.transition(scenario.id, "ingesting");
    await repos.worlds.transition(world.id, "building");
    const report = await repos.reports.insert({
      scenarioId: scenario.id,
      runGroupId: group.id,
      template: "market_pulse",
      title: "Pulse",
      isMock: true,
      promptVersion: "report-section@1",
      seed: 1000,
    });
    const panel = await repos.interviews.insert({
      scenarioId: scenario.id,
      runGroupId: group.id,
      runId: runs[0]?.id ?? "",
      kind: "panel",
      status: "queued",
      title: "Panel",
      promptVersion: "panel-answer@1",
      seed: 1000,
    });
    const patch = { phase: "extracting", done: 1, total: 4 };

    for (const subject of [
      { kind: "scenario", id: scenario.id },
      { kind: "world", id: world.id },
      { kind: "report", id: report.id },
      { kind: "interview", id: panel.id },
    ] as const)
      await reporter(subject).update(patch);

    const expected = { ...patch, updatedAt: NOW.toISOString() };
    expect((await repos.scenarios.findById(scenario.id))?.progress).toMatchObject(expected);
    expect((await repos.worlds.findById(world.id))?.progress).toMatchObject(expected);
    expect((await repos.reports.findById(report.id))?.progress).toMatchObject(expected);
    expect((await repos.interviews.findById(panel.id))?.progress).toMatchObject(expected);
  });

  it("leaves progress alone once the subject left its working states", async () => {
    const { scenario } = await makeRunFixture(t.db);

    await reporter({ kind: "scenario", id: scenario.id }).update({
      phase: "late",
      done: 9,
      total: 9,
    });

    expect((await repos.scenarios.findById(scenario.id))?.progress ?? null).toBeNull();
  });

  it("logs job events with the subject's scenario, run and current step", async () => {
    const { scenario, world, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";

    await runInStep("build-population", () =>
      reporter({ kind: "world", id: world.id }).log("info", "world.step", "Population built"),
    );
    await reporter({ kind: "run", id: runId }).log("warn", "run.slow", "Slow batch");
    await reporter({ kind: "run", id: runId }).log("debug", "run.trace", "Hidden at info");

    const worldEvents = await repos.jobEvents.list({
      refType: "world",
      refId: world.id,
      limit: 10,
    });
    const runEvents = await repos.jobEvents.list({
      refType: "run",
      refId: runId,
      limit: 10,
    });
    expect(worldEvents.map((e) => [e.scenarioId, e.code, e.runId, e.stepId])).toEqual([
      [scenario.id, "world.step", null, "build-population"],
    ]);
    expect(runEvents.map((e) => [e.code, e.runId, e.stepId])).toEqual([["run.slow", runId, null]]);
  });

  it("fails loudly for a subject that does not exist", async () => {
    await expect(
      reporter({ kind: "report", id: newId() }).log("info", "x", "y"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("logs panel events with the interview's scenario and run", async () => {
    const { scenario, group, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const panel = await repos.interviews.insert({
      scenarioId: scenario.id,
      runGroupId: group.id,
      runId,
      kind: "panel",
      status: "queued",
      title: "Panel",
      promptVersion: "panel-answer@1",
      seed: 1000,
    });

    await reporter({ kind: "interview", id: panel.id }).log("info", "panel.batch", "Batch done");
    await reporter({ kind: "interview", id: panel.id }).log("info", "panel.batch", "Batch two");

    const events = await repos.jobEvents.list({ refType: "interview", refId: panel.id, limit: 10 });
    expect(events.map((e) => [e.scenarioId, e.runId, e.message])).toEqual([
      [scenario.id, runId, "Batch done"],
      [scenario.id, runId, "Batch two"],
    ]);
    await expect(
      reporter({ kind: "interview", id: newId() }).log("info", "x", "y"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("flags stalled running subjects and stops cancelled runs at the step boundary", async () => {
    const { group, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const sixMinutesAgo = new Date(NOW.getTime() - 6 * 60_000);

    expect(isStalled({ status: "running", updatedAt: sixMinutesAgo }, NOW)).toBe(true);
    expect(isStalled({ status: "queued", updatedAt: sixMinutesAgo }, NOW)).toBe(false);
    await expect(assertNotCancelled(t.db, runId)).resolves.toBeUndefined();
    await repos.runs.requestCancel(group.id);
    await expect(assertNotCancelled(t.db, runId)).rejects.toBeInstanceOf(JobCancelledError);
    await expect(assertNotCancelled(t.db, newId())).rejects.toBeInstanceOf(NotFoundError);
  });
});
