import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";

import { NOW, makeRunFixture } from "../helpers/factories";

describe("report, interview and cascade behaviour", () => {
  let t: TestDatabase;
  let repos: Repositories;

  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  const newReport = (scenarioId: string, runGroupId: string) => ({
    scenarioId,
    runGroupId,
    template: "launch_pricing_memo" as const,
    title: "Is $249 right?",
    isMock: true,
    promptVersion: "report-section@1",
    seed: 1000,
  });

  it("writes report sections one by one and moves the report to ready", async () => {
    const { scenario, group } = await makeRunFixture(t.db);
    const report = await repos.reports.insert(newReport(scenario.id, group.id));
    const section = {
      id: "timeline",
      title: "How the conversation evolved",
      status: "ok" as const,
      attempts: 1,
      bodyMd: "Text.",
      charts: [],
      evidence: [],
    };

    await repos.reports.upsertSection(report.id, section);
    await repos.reports.upsertSection(report.id, { ...section, bodyMd: "Rewritten." });
    await repos.reports.transition(report.id, "generating", { startedAt: NOW });
    const ready = await repos.reports.transition(report.id, "ready", { completedAt: NOW });

    expect(ready.status).toBe("ready");
    expect(ready.sections.map((s) => s.bodyMd)).toEqual(["Rewritten."]);
  });

  it("appends chat turns and runs a panel through its states", async () => {
    const { scenario, group, runs, agents } = await makeRunFixture(t.db);
    const base = {
      scenarioId: scenario.id,
      runGroupId: group.id,
      runId: runs[0]?.id ?? "",
      promptVersion: "interview-chat@1",
      seed: 1000,
    };
    const chat = await repos.interviews.insert({
      ...base,
      kind: "chat",
      status: "active",
      agentId: agents[0]?.id ?? null,
      title: "Agent 0",
    });
    const turn = (id: string, role: "user" | "agent") => ({
      id,
      role,
      text: `${role} says hi`,
      at: NOW.toISOString(),
    });

    await repos.interviews.appendTurns(chat.id, [turn("t1", "user")]);
    const updated = await repos.interviews.appendTurns(chat.id, [turn("t2", "agent")]);
    const panel = await repos.interviews.insert({
      ...base,
      kind: "panel",
      status: "queued",
      title: "Price panel",
    });
    await repos.interviews.transition(panel.id, "running");

    expect(updated.transcript.map((x) => x.id)).toEqual(["t1", "t2"]);
    expect((await repos.interviews.transition(panel.id, "completed")).status).toBe("completed");
  });

  it("deletes everything a scenario owns in one statement", async () => {
    const { scenario } = await makeRunFixture(t.db);
    await repos.jobEvents.append({
      scenarioId: scenario.id,
      refType: "scenario",
      refId: scenario.id,
      level: "info",
      code: "test",
      message: "x",
    });

    await repos.scenarios.remove(scenario.id);
    const { rows } = await t.client.query<{ total: number }>(
      "select (select count(*) from worlds) + (select count(*) from agents) + (select count(*) from run_groups) + (select count(*) from runs) + (select count(*) from job_events) as total",
    );

    expect(Number(rows[0]?.total)).toBe(0);
  });
});
