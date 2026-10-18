import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import {
  createRepositories,
  type NewPostRecord,
  type PostQuery,
  type Repositories,
} from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import { InvalidStateError, ValidationError } from "@/lib/utils/errors";
import { newId } from "@/lib/utils/ids";

import { agentRow, makeRunFixture } from "../helpers/factories";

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

const STATE = {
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

type RunFixture = Awaited<ReturnType<typeof makeRunFixture>>;

const exposure = (runId: string, agentId: string, postIds: string[], threadIds: string[] = []) => ({
  runId,
  round: 1,
  agentId,
  postIds,
  threadIds,
  subjectExposed: true,
});

/** A world template that both replicas also reference, one copy of it per run, and engagement. */
async function sharedTemplateFixture(repos: Repositories, { world, runs, agents }: RunFixture) {
  const [runA, runB] = runs.map((r) => r.id);
  const [a0, a1, a2] = agents.map((a) => a.id);
  if (!runA || !runB || !a0 || !a1 || !a2) throw new Error("fixture missing");
  const [template] = await repos.posts.upsertMany([post(world.id, null, 1)]);
  if (!template) throw new Error("template missing");
  const seedCopy = { kind: "seed" as const, round: 0, originPostId: template.id };
  const [copyA, copyB] = await repos.posts.upsertMany([
    post(world.id, runA, 1, seedCopy),
    post(world.id, runB, 1, seedCopy),
  ]);
  if (!copyA || !copyB) throw new Error("copies missing");
  const replyTo = (id: string) => ({ kind: "reply" as const, parentPostId: id, rootPostId: id });
  await repos.posts.upsertMany([
    post(world.id, runA, 100001, replyTo(copyA.id)),
    post(world.id, runA, 100005, replyTo(template.id)),
    post(world.id, runB, 100001, replyTo(template.id)),
  ]);
  await repos.posts.upsertReactions([
    { runId: runA, round: 1, postId: copyA.id, agentId: a1 },
    { runId: runB, round: 1, postId: copyB.id, agentId: a2 },
    { runId: runB, round: 1, postId: template.id, agentId: a2 },
  ]);
  await repos.posts.upsertExposures([
    exposure(runA, a0, [copyA.id], [copyA.id]),
    exposure(runA, a1, [copyA.id, template.id]),
    exposure(runB, a2, [copyB.id, template.id]),
  ]);
  return { runA, runB, ids: [template.id, copyA.id, copyB.id] as const };
}

/** like, reply, repost, quote, exposure counts and engagement of each post, in the order given. */
async function counters(repos: Repositories, ids: readonly string[]) {
  const rows = await repos.posts.findByIds(ids);
  return ids.map((id) => {
    const p = rows.find((row) => row.id === id);
    return [
      p?.likeCount,
      p?.replyCount,
      p?.repostCount,
      p?.quoteCount,
      p?.exposureCount,
      p?.engagement,
    ];
  });
}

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

  it("returns feed candidates from the run's own round window, its seed copies included", async () => {
    const { world, runs } = await makeRunFixture(t.db);
    const [runA, runB] = runs.map((r) => r.id);
    if (!runA || !runB) throw new Error("runs missing");
    const [template] = await repos.posts.upsertMany([post(world.id, null, 1)]);
    await repos.posts.upsertMany([
      post(world.id, runA, 1, { kind: "seed", round: 0, originPostId: template?.id }),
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
      [1, runA],
      [100001, runA],
    ]);
    expect(candidates[0]?.originPostId).toBe(template?.id);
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

  it("recounts only rows of the given run and never writes world-level seed templates", async () => {
    const { runA, runB, ids } = await sharedTemplateFixture(repos, await makeRunFixture(t.db));
    const [template, copyA, copyB] = ids;

    await repos.posts.recountCounters(runA, [template, copyA]);
    await repos.posts.recountCounters(runB, [template, copyB]);
    const aThenB = await counters(repos, ids);
    await repos.posts.recountCounters(runB, [template, copyB]);
    await repos.posts.recountCounters(runA, [template, copyA]);

    expect(await counters(repos, ids)).toEqual(aThenB);
    expect(aThenB).toEqual([
      [0, 0, 0, 0, 0, 0],
      [1, 1, 0, 0, 2, 3],
      [1, 0, 0, 0, 1, 1],
    ]);
  });

  it("filters the post browser by community and thread and pages in either order", async () => {
    const { world, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const forum = (seq: number, community: string, overrides: Partial<NewPostRecord> = {}) =>
      post(world.id, runId, seq, { platform: "forum", communitySlug: community, ...overrides });
    const [root] = await repos.posts.upsertMany([forum(100001, "gear-talk", { title: "Apex?" })]);
    if (!root) throw new Error("root missing");
    const reply = { kind: "reply" as const, parentPostId: root.id, rootPostId: root.id };
    await repos.posts.upsertMany([
      forum(100005, "value-hunters", { title: "Deals" }),
      post(world.id, runId, 100009),
      forum(200001, "gear-talk", reply),
      forum(200005, "gear-talk", reply),
    ]);
    const seqs = async (query: Omit<PostQuery, "runId">) =>
      (await repos.posts.list({ runId, ...query })).map((p) => p.seq);

    expect(await seqs({ community: "gear-talk", limit: 10 })).toEqual([200005, 200001, 100001]);
    expect(await seqs({ threadId: root.id, order: "asc", limit: 10 })).toEqual([
      100001, 200001, 200005,
    ]);
    expect(await seqs({ limit: 2 })).toEqual([200005, 200001]);
    expect(await seqs({ cursorSeq: 200001, limit: 2 })).toEqual([100009, 100005]);
    expect(await seqs({ order: "asc", cursorSeq: 100005, limit: 2 })).toEqual([100009, 200001]);
  });

  it("stores hot scores for the run's own posts only", async () => {
    const { world, runs } = await makeRunFixture(t.db);
    const [runA, runB] = runs.map((r) => r.id);
    if (!runA || !runB) throw new Error("runs missing");
    const [mine, theirs] = await repos.posts.upsertMany([
      post(world.id, runA, 100001, { platform: "forum", title: "Mine" }),
      post(world.id, runB, 100001, { platform: "forum", title: "Theirs" }),
    ]);
    if (!mine || !theirs) throw new Error("posts missing");

    await repos.posts.setHotScores(runA, [
      { id: mine.id, hotScore: 2.5 },
      { id: theirs.id, hotScore: 9 },
    ]);
    const stored = new Map(
      (await repos.posts.findByIds([mine.id, theirs.id])).map((p) => [p.id, p.hotScore]),
    );

    expect(stored.get(mine.id)).toBe(2.5);
    expect(stored.get(theirs.id)).toBeNull();
  });

  it("fails loudly on a malformed post id and refuses a non-finite hot score", async () => {
    const { world, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const forum = (seq: number) => post(world.id, runId, seq, { platform: "forum", title: "T" });
    const [mine, other] = await repos.posts.upsertMany([forum(100001), forum(100005)]);
    if (!mine || !other) throw new Error("posts missing");
    const score = (id: string, hotScore: number) =>
      repos.posts.setHotScores(runId, [{ id, hotScore }]);

    // A comma or a brace in an id once split the array literal into extra elements.
    await expect(score(`${mine.id},${other.id}`, 1)).rejects.toThrow();
    await expect(score(`${mine.id}}`, 1)).rejects.toThrow();
    await expect(score(mine.id, Number.NaN)).rejects.toBeInstanceOf(ValidationError);
    await expect(score(mine.id, Number.POSITIVE_INFINITY)).rejects.toBeInstanceOf(ValidationError);

    expect((await repos.posts.findByIds([mine.id, other.id])).map((p) => p.hotScore)).toEqual([
      null,
      null,
    ]);
  });

  it("lists a round's agent states in agent index order, not id order", async () => {
    const { world, runs } = await makeRunFixture(t.db, { agents: 0 });
    const runId = runs[0]?.id ?? "";
    const ids = Array.from({ length: 4 }, () => newId());
    const byIndex = ids.toReversed();
    const agents = await repos.agents.upsertMany(
      byIndex.map((id, index) => agentRow(world.id, index, { id })),
    );
    await repos.agentStates.upsertMany(
      agents.map((agent) => ({ runId, agentId: agent.id, round: 1, ...STATE })),
    );

    const listed = await repos.agentStates.listByRound(runId, 1);

    expect(listed.map((s) => s.agentId)).toEqual(byIndex);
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
