import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import { ValidationError } from "@/lib/utils/errors";
import { newId } from "@/lib/utils/ids";

import { NOW, makeRunFixture } from "../helpers/factories";

/** Every table of DATA_MODEL.md section 4 except app_meta: all of them hang off a scenario. */
const DOMAIN_TABLES = [
  "agent_follows",
  "agent_states",
  "agents",
  "communities",
  "entities",
  "exposures",
  "facts",
  "interviews",
  "job_events",
  "llm_calls",
  "narratives",
  "posts",
  "reactions",
  "relations",
  "reports",
  "run_events",
  "run_groups",
  "run_rounds",
  "runs",
  "scenarios",
  "seed_documents",
  "worlds",
] as const;

type Fixture = Awaited<ReturnType<typeof makeRunFixture>>;

async function countRows(t: TestDatabase): Promise<Record<string, number>> {
  const union = DOMAIN_TABLES.map(
    (name) => `select '${name}' as name, count(*)::int as n from ${name}`,
  ).join(" union all ");
  const { rows } = await t.client.query<{ name: string; n: number }>(union);
  return Object.fromEntries(rows.map((row) => [row.name, row.n]));
}

async function addKnowledge(repos: Repositories, scenarioId: string): Promise<void> {
  const seed = await repos.seeds.insert({
    scenarioId,
    kind: "text",
    title: "Facts",
    contentText: "Apex facts.",
  });
  const entity = (name: string) => ({
    id: newId(),
    name,
    normalizedName: name.toLowerCase(),
    type: "product" as const,
    salience: 1,
    model: "mock",
    promptVersion: "kg-extract@1",
  });
  const [apex, rival] = [entity("Apex"), entity("Rival")];
  await repos.knowledge.replace(scenarioId, {
    entities: [apex, rival],
    relations: [{ sourceEntityId: apex.id, targetEntityId: rival.id, type: "competes_with" }],
    facts: [
      {
        statement: "Apex costs $249.",
        entityIds: [apex.id],
        seedDocumentId: seed.id,
        chunkIndex: 0,
        quote: "Apex facts.",
        confidence: 0.7,
        salience: 1,
      },
    ],
  });
}

async function addWorldRows(repos: Repositories, { world, agents, group }: Fixture) {
  const [a, b] = agents;
  if (!a || !b) throw new Error("agents missing");
  await repos.agents.insertFollows([
    { worldId: world.id, followerId: a.id, followeeId: b.id, origin: "initial" },
  ]);
  await repos.communities.upsertMany([
    { worldId: world.id, slug: "gear-talk", name: "Gear talk", description: "Paddles." },
  ]);
  await repos.runEvents.insertMany([
    {
      runGroupId: group.id,
      ordinal: 0,
      simMinute: 540,
      round: 1,
      authorKind: "brand",
      authorLabel: "Brand",
      platform: "feed",
      title: "Launch post",
      content: "The Apex is here.",
      sentiment: 0.6,
    },
  ]);
}

async function addRunRows(repos: Repositories, { world, agents, runs }: Fixture) {
  const [a, b] = agents;
  const runId = runs[0]?.id;
  if (!a || !b || !runId) throw new Error("fixture missing");
  const [post] = await repos.posts.upsertMany([
    {
      worldId: world.id,
      runId,
      round: 1,
      seq: 100001,
      simMinute: 600,
      platform: "feed",
      kind: "post",
      authorAgentId: a.id,
      content: "Thoughts on the Apex?",
      sentiment: 0,
      mentionsSubject: true,
    },
  ]);
  if (!post) throw new Error("post missing");
  await repos.posts.upsertReactions([{ runId, round: 1, postId: post.id, agentId: b.id }]);
  await repos.posts.upsertExposures([
    { runId, round: 1, agentId: b.id, postIds: [post.id], subjectExposed: true },
  ]);
  await repos.agentStates.upsertMany([
    {
      runId,
      agentId: a.id,
      round: 0,
      awareness: 0.2,
      sentiment: 0,
      intent: 0.1,
      confidence: 0.5,
      stanceText: "Undecided.",
      aware: false,
      shadowAwareness: 0.2,
      shadowSentiment: 0,
      shadowIntent: 0.1,
    },
  ]);
  await repos.runRounds.insertPending(runId, [{ round: 0, simStartMinute: 540, hours: 0 }]);
  await repos.agents.insertFollows([
    { worldId: world.id, runId, followerId: b.id, followeeId: a.id, origin: "simulated", round: 1 },
  ]);
}

async function addArtifacts(repos: Repositories, { scenario, group, runs, agents }: Fixture) {
  const runId = runs[0]?.id ?? "";
  const ids = { scenarioId: scenario.id, runGroupId: group.id, seed: 1000 };
  await repos.narratives.replaceRound(runId, 1, [
    {
      kind: "narrative",
      ordinal: 0,
      title: "Price debate",
      summary: "Players debate whether the price is fair.",
      stance: "mixed",
      momentum: "rising",
      shareOfPosts: 0.5,
      model: "mock",
      promptVersion: "narratives@1",
      seed: 1000,
    },
  ]);
  await repos.reports.insert({
    ...ids,
    template: "market_pulse",
    title: "Pulse",
    isMock: true,
    promptVersion: "report-section@1",
  });
  await repos.interviews.insert({
    ...ids,
    runId,
    kind: "chat",
    status: "active",
    agentId: agents[0]?.id ?? null,
    title: "Agent 0",
    promptVersion: "interview-chat@1",
  });
}

async function addTelemetry(repos: Repositories, { scenario, runs }: Fixture) {
  const runId = runs[0]?.id ?? "";
  await repos.llmCalls.insertMany([
    {
      scenarioId: scenario.id,
      refType: "run",
      refId: runId,
      runId,
      role: "agent",
      purpose: "agent_turn",
      provider: "mock",
      model: "mock",
      promptVersion: "agent-turn@1",
      status: "ok",
    },
  ]);
  await repos.jobEvents.append({
    scenarioId: scenario.id,
    refType: "scenario",
    refId: scenario.id,
    level: "info",
    code: "test",
    message: "x",
  });
}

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

  it("reads report and interview headers without their documents", async () => {
    const { scenario, group, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const report = await repos.reports.insert(newReport(scenario.id, group.id));
    const panel = await repos.interviews.insert({
      scenarioId: scenario.id,
      runGroupId: group.id,
      runId,
      kind: "panel",
      status: "queued",
      title: "Price panel",
      promptVersion: "panel-answer@1",
      seed: 1000,
    });
    const progress = { phase: "answering", done: 1, total: 4, updatedAt: NOW.toISOString() };
    await repos.interviews.update(panel.id, { progress });

    expect(await repos.reports.findHeader(report.id)).toEqual({
      id: report.id,
      scenarioId: scenario.id,
      status: "queued",
      progress: null,
    });
    expect(await repos.interviews.findHeader(panel.id)).toEqual({
      id: panel.id,
      scenarioId: scenario.id,
      runId,
      status: "queued",
      progress,
    });
    expect(await repos.reports.findHeader(newId())).toBeNull();
    expect(await repos.interviews.findHeader(newId())).toBeNull();
  });

  it("writes job progress in one conditional update, only in the allowed statuses", async () => {
    // Arrange
    const { scenario, group, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const report = await repos.reports.insert(newReport(scenario.id, group.id));
    const panel = await repos.interviews.insert({
      scenarioId: scenario.id,
      runGroupId: group.id,
      runId,
      kind: "panel",
      status: "queued",
      title: "Price panel",
      promptVersion: "panel-answer@1",
      seed: 1000,
    });
    const progress = { phase: "writing", done: 2, total: 6, updatedAt: NOW.toISOString() };

    // Act
    const written = await repos.reports.setProgress(report.id, progress, ["queued", "generating"]);
    const skipped = await repos.reports.setProgress(report.id, { ...progress, done: 3 }, [
      "generating",
    ]);
    const answered = await repos.interviews.setProgress(panel.id, progress, ["queued", "running"]);

    // Assert
    expect(written).toEqual({ id: report.id, scenarioId: scenario.id, status: "queued", progress });
    expect(skipped).toBeNull();
    expect((await repos.reports.findHeader(report.id))?.progress).toEqual(progress);
    expect(answered).toEqual({
      id: panel.id,
      scenarioId: scenario.id,
      runId,
      status: "queued",
      progress,
    });
    expect(await repos.reports.setProgress(newId(), progress, ["queued"])).toBeNull();
    expect(await repos.interviews.setProgress(newId(), progress, ["queued"])).toBeNull();
    await expect(
      repos.interviews.setProgress(panel.id, { ...progress, done: -1 }, ["queued"]),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("deletes the rows of all 22 domain tables a scenario owns in one statement", async () => {
    const fixture = await makeRunFixture(t.db);
    await addKnowledge(repos, fixture.scenario.id);
    await addWorldRows(repos, fixture);
    await addRunRows(repos, fixture);
    await addArtifacts(repos, fixture);
    await addTelemetry(repos, fixture);
    const before = await countRows(t);

    await repos.scenarios.remove(fixture.scenario.id);

    expect(Object.keys(before).toSorted()).toEqual([...DOMAIN_TABLES]);
    expect(Object.entries(before).filter(([, n]) => n === 0)).toEqual([]);
    expect(await countRows(t)).toEqual(Object.fromEntries(DOMAIN_TABLES.map((name) => [name, 0])));
  });
});
