import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type NewPostRecord, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import { InvalidStateError } from "@/lib/utils/errors";

import { makeRunFixture } from "../helpers/factories";

const post = (
  worldId: string,
  runId: string | null,
  seq: number,
  overrides: Partial<NewPostRecord> = {},
): NewPostRecord => ({
  worldId,
  runId,
  round: runId ? 1 : 0,
  seq,
  simMinute: 600,
  platform: "feed",
  kind: runId ? "post" : "seed",
  content: `Post ${seq}`,
  sentiment: 0.1,
  mentionsSubject: false,
  ...overrides,
});

describe("posts, rounds and agent-state repositories", () => {
  let t: TestDatabase;
  let repos: Repositories;

  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("upserts posts by (world, run, seq) so a retried batch overwrites the same rows", async () => {
    const { world, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";

    await repos.posts.upsertMany([post(world.id, runId, 100001)]);
    await repos.posts.upsertMany([post(world.id, runId, 100001, { content: "Edited" })]);

    expect((await repos.posts.list({ runId, limit: 10 })).map((p) => p.content)).toEqual([
      "Edited",
    ]);
  });

  it("stores a title on forum thread roots only, up to 120 chars", async () => {
    const { world, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const forum = { platform: "forum" as const, title: "Is the Apex worth $249?" };

    const [root] = await repos.posts.upsertMany([post(world.id, runId, 100001, forum)]);

    expect(root?.title).toBe("Is the Apex worth $249?");
    await expect(
      repos.posts.upsertMany([post(world.id, runId, 100002, { ...forum, parentPostId: root?.id })]),
    ).rejects.toThrow();
    await expect(
      repos.posts.upsertMany([post(world.id, runId, 100003, { title: "Feed title" })]),
    ).rejects.toThrow();
    await expect(
      repos.posts.upsertMany([post(world.id, runId, 100004, { ...forum, title: "x".repeat(121) })]),
    ).rejects.toThrow();
  });

  it("returns feed candidates from the round window plus the world's seed posts", async () => {
    const { world, runs } = await makeRunFixture(t.db);
    const [runA, runB] = runs.map((r) => r.id);
    if (!runA || !runB) throw new Error("runs missing");
    await repos.posts.upsertMany([
      post(world.id, null, 1),
      post(world.id, runA, 100001),
      post(world.id, runB, 100001),
      post(world.id, runA, 300001, { round: 3 }),
    ]);

    const candidates = await repos.posts.listInRounds({
      worldId: world.id,
      runId: runA,
      fromRound: 0,
      toRound: 2,
    });

    expect(candidates.map((p) => [p.seq, p.runId])).toEqual([
      [1, null],
      [100001, runA],
    ]);
  });

  it("recounts engagement from rows: likes + 2 replies + 3 reposts + 3 quotes", async () => {
    const { world, runs, agents } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const [root] = await repos.posts.upsertMany([post(world.id, runId, 100001)]);
    if (!root) throw new Error("root missing");
    await repos.posts.upsertMany([
      post(world.id, runId, 100005, { kind: "reply", parentPostId: root.id, rootPostId: root.id }),
      post(world.id, runId, 100009, { kind: "repost", quotedPostId: root.id, content: "" }),
    ]);
    const like = { runId, round: 1, postId: root.id, agentId: agents[1]?.id ?? "" };
    await repos.posts.upsertReactions([like, like]);

    await repos.posts.recountCounters(runId, [root.id]);
    await repos.posts.recountCounters(runId, [root.id]);
    const [counted] = await repos.posts.findByIds([root.id]);

    expect(counted).toMatchObject({
      likeCount: 1,
      replyCount: 1,
      repostCount: 1,
      quoteCount: 0,
      engagement: 6,
    });
  });

  it("walks rounds pending -> running -> settled and refuses to skip a step", async () => {
    const { runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    await repos.runRounds.insertPending(
      runId,
      [0, 1].map((round) => ({ round, simStartMinute: 540, hours: 12 })),
    );

    await expect(repos.runRounds.update(runId, 1, { status: "settled" })).rejects.toBeInstanceOf(
      InvalidStateError,
    );
    await repos.runRounds.update(runId, 1, { status: "running", plannedBatches: 1 });
    const settled = await repos.runRounds.update(runId, 1, {
      status: "settled",
      completedBatches: 1,
    });

    expect(settled).toMatchObject({ status: "settled", plannedBatches: 1, completedBatches: 1 });
  });

  it("upserts agent states and exposures by their natural keys", async () => {
    const { runs, agents } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const agentId = agents[0]?.id ?? "";
    const state = {
      runId,
      agentId,
      round: 1,
      awareness: 0.5,
      sentiment: 0.1,
      intent: 0.2,
      confidence: 0.5,
      stanceText: "ok",
      aware: true,
      shadowAwareness: 0.5,
      shadowSentiment: 0.1,
      shadowIntent: 0.2,
    };

    await repos.agentStates.upsertMany([state]);
    await repos.agentStates.upsertMany([{ ...state, sentiment: 0.3 }]);
    await repos.posts.upsertExposures([{ runId, round: 1, agentId, subjectExposed: true }]);
    await repos.posts.upsertExposures([
      { runId, round: 1, agentId, subjectExposed: false, newItemCount: 2 },
    ]);

    expect((await repos.agentStates.listByRound(runId, 1)).map((s) => s.sentiment)).toEqual([0.3]);
    expect(
      await repos.posts.listRecentExposures({ runId, agentId, beforeRound: 5, limit: 6 }),
    ).toEqual([expect.objectContaining({ subjectExposed: false, newItemCount: 2 })]);
  });
});
