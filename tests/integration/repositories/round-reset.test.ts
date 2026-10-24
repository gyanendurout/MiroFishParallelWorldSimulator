// tests/integration/repositories/round-reset.test.ts — D11: runRounds.reset(runId, r) clears round r of one replica only (G1 review)
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type AgentRecord, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import { ValidationError } from "@/lib/utils/errors";

import { makeRunFixture } from "../helpers/factories";

type Fixture = Awaited<ReturnType<typeof makeRunFixture>>;

/** One row of each of the six tables the reset clears, for (run, round). */
async function writeRound(
  repos: Repositories,
  f: Fixture,
  runId: string,
  round: number,
): Promise<void> {
  const [a, b] = f.agents as [AgentRecord, AgentRecord];
  const [post] = await repos.posts.upsertMany([
    {
      worldId: f.world.id,
      runId,
      round,
      seq: round * 100_000 + 1,
      simMinute: 600 + round,
      platform: "feed",
      kind: "post",
      authorAgentId: a.id,
      content: `round ${round}`,
      sentiment: 0,
      mentionsSubject: false,
    },
  ]);
  const postId = post?.id ?? "";
  await repos.posts.upsertReactions([{ runId, round, postId, agentId: b.id, kind: "like" }]);
  await repos.posts.upsertExposures([
    {
      runId,
      round,
      agentId: b.id,
      postIds: [postId],
      threadIds: [],
      seenReplyIds: [],
      subjectExposed: false,
      subjectItemCount: 0,
      newItemCount: 1,
    },
  ]);
  await repos.narratives.replaceRound(runId, round, [
    {
      kind: "narrative",
      ordinal: 1,
      title: "Grip talk",
      summary: "Players compare grips.",
      stance: "neutral",
      segmentsDriving: ["REG"],
      representativePostIds: [postId],
      momentum: "steady",
      shareOfPosts: 1,
      risk: null,
      model: "mock",
      promptVersion: "narratives@1",
      seed: 1,
    },
  ]);
  // follows_uq is (run, follower, followee): each round follows in another direction
  const [follower, followee] = round % 2 === 1 ? [b, a] : [a, b];
  await repos.agents.insertFollows([
    {
      worldId: f.world.id,
      runId,
      followerId: follower.id,
      followeeId: followee.id,
      origin: "simulated",
      round,
    },
  ]);
  await repos.agentStates.upsertMany(
    [a, b].map((agent) => ({
      runId,
      agentId: agent.id,
      round,
      awareness: 0.2,
      sentiment: 0.1,
      intent: 0.15,
      confidence: 0.5,
      stanceText: "Curious.",
      aware: false,
      shadowAwareness: 0.2,
      shadowSentiment: 0.1,
      shadowIntent: 0.15,
    })),
  );
}

/** The rounds present per table for one run (seed copies are its round-0 posts). */
async function roundsOf(repos: Repositories, f: Fixture, runId: string) {
  const states = await Promise.all([1, 2].map((r) => repos.agentStates.listByRound(runId, r)));
  return {
    posts: (
      await repos.posts.listInRounds({ worldId: f.world.id, runId, fromRound: 0, toRound: 3 })
    ).map((p) => p.round),
    reactions: (await repos.posts.listReactions(runId, { fromRound: 0, toRound: 3 })).map(
      (r) => r.round,
    ),
    exposures: (await repos.posts.listExposures(runId, { fromRound: 0, toRound: 3 })).map(
      (e) => e.round,
    ),
    narratives: (await repos.narratives.listByRun(runId)).map((n) => n.round),
    follows: (await repos.agents.listFollows(f.world.id, runId))
      .filter((x) => x.runId === runId)
      .map((x) => x.round),
    states: states.flat().map((s) => s.round),
  };
}

describe("runRounds.reset (D11, G1 review)", () => {
  let t: TestDatabase;
  let repos: Repositories;
  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  async function fixture(): Promise<Fixture> {
    const f = await makeRunFixture(t.db);
    await repos.posts.upsertMany([
      {
        worldId: f.world.id,
        runId: null,
        round: 0,
        seq: 1,
        simMinute: -600,
        platform: "feed",
        kind: "seed",
        authorAgentId: f.agents[0]?.id ?? null,
        content: "Warm-up drills tonight.",
        sentiment: 0.2,
        mentionsSubject: false,
      },
    ]);
    for (const run of f.runs) {
      await repos.posts.materializeSeeds(run.id);
      await repos.runRounds.insertPending(
        run.id,
        [0, 1, 2].map((round) => ({ round, simStartMinute: 600 * round, hours: 12 })),
      );
      for (const round of [1, 2]) await writeRound(repos, f, run.id, round);
    }
    return f;
  }

  it("clears round r of all six tables for that replica only and keeps earlier rounds and the run_rounds row", async () => {
    const f = await fixture();
    const [first, second] = f.runs.map((r) => r.id) as [string, string];
    await repos.transaction((tx) => tx.runRounds.reset(first, 2));
    expect(await roundsOf(repos, f, first)).toEqual({
      posts: [0, 1],
      reactions: [1],
      exposures: [1],
      narratives: [1],
      follows: [1],
      states: [1, 1],
    });
    expect(await roundsOf(repos, f, second)).toEqual({
      posts: [0, 1, 2],
      reactions: [1, 2],
      exposures: [1, 2],
      narratives: [1, 2],
      follows: [1, 2],
      states: [1, 1, 2, 2],
    });
    expect((await repos.runRounds.listRange(first)).map((r) => r.round)).toEqual([0, 1, 2]);
  });

  it("returns the round's run_rounds row to pending with counters and metrics cleared, even after it settled (resume)", async () => {
    const f = await fixture();
    const [first, second] = f.runs.map((r) => r.id) as [string, string];
    for (const runId of [first, second]) {
      await repos.runRounds.update(runId, 2, { status: "running", activeCount: 3, plannedBatches: 1, completedBatches: 1, llmCalls: 3, costUsd: 0.5, startedAt: new Date("2026-10-18T12:00:00Z") });
      await repos.runRounds.update(runId, 2, { status: "settled", settledAt: new Date("2026-10-18T12:05:00Z") });
    }
    await repos.transaction((tx) => tx.runRounds.reset(first, 2));
    const view = async (runId: string) => (await repos.runRounds.listRange(runId, { from: 2, to: 2 })).map((r) => [r.status, r.activeCount, r.plannedBatches, r.completedBatches, r.llmCalls, r.costUsd, r.metrics, r.startedAt, r.settledAt]);
    expect(await view(first)).toEqual([["pending", 0, 0, 0, 0, 0, null, null, null]]);
    expect((await view(second))[0]?.[0]).toBe("settled");
    await repos.runRounds.update(first, 2, { status: "running" }); // the events step can start the round again
  });

  it("clearTurns removes only the given agents' round-r posts, reactions and follows of that replica (batch retry)", async () => {
    const f = await fixture();
    const [first, second] = f.runs.map((r) => r.id) as [string, string];
    const [a, b] = f.agents as [AgentRecord, AgentRecord];
    await repos.posts.upsertMany([{ worldId: f.world.id, runId: first, round: 2, seq: 290_000, simMinute: 700, platform: "feed", kind: "event", authorAgentId: a.id, content: "Launch", sentiment: 0.5, mentionsSubject: true }]);
    await repos.transaction((tx) => tx.runRounds.clearTurns(first, 2, [a.id, b.id]));
    const after = await roundsOf(repos, f, first);
    expect([after.posts, after.reactions, after.follows, after.exposures, after.states]).toEqual([[0, 1, 2], [1], [1], [1, 2], [1, 1, 2, 2]]);
    expect((await repos.posts.listInRounds({ worldId: f.world.id, runId: first, fromRound: 2, toRound: 2 })).map((p) => p.kind)).toEqual(["event"]);
    expect((await roundsOf(repos, f, second)).reactions).toEqual([1, 2]);
    await repos.runRounds.clearTurns(first, 1, []); // no agents: nothing to do
    expect((await roundsOf(repos, f, first)).reactions).toEqual([1]);
  });

  it("refuses round 0 (the seed copies) and non-integer rounds", async () => {
    const f = await fixture();
    const runId = f.runs[0]?.id ?? "";
    await expect(repos.runRounds.reset(runId, 0)).rejects.toBeInstanceOf(ValidationError);
    await expect(repos.runRounds.reset(runId, 1.5)).rejects.toBeInstanceOf(ValidationError);
    expect((await roundsOf(repos, f, runId)).posts).toEqual([0, 1, 2]);
  });
});
