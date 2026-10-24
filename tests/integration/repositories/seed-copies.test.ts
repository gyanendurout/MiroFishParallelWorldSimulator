import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type NewPostRecord, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import { NotFoundError } from "@/lib/utils/errors";
import { newId } from "@/lib/utils/ids";

import { makeRunFixture } from "../helpers/factories";

/** A world-level seed template (run_id null, round 0) carrying `likes` synthetic initial likes. */
const template = (
  worldId: string,
  seq: number,
  likes: number,
  overrides: Partial<NewPostRecord> = {},
): NewPostRecord => ({
  worldId,
  runId: null,
  round: 0,
  seq,
  simMinute: -600 + seq,
  platform: "feed",
  kind: "seed",
  content: `Seed ${seq}`,
  sentiment: 0.1,
  mentionsSubject: false,
  likeCount: likes,
  baseLikeCount: likes,
  engagement: likes,
  ...overrides,
});

const runPost = (worldId: string, runId: string, seq: number): NewPostRecord => ({
  ...template(worldId, seq, 0),
  runId,
  round: 1,
  kind: "post",
});

describe("seed post templates and their run copies (DATA_MODEL.md section 4.13)", () => {
  let t: TestDatabase;
  let repos: Repositories;

  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("lists a world's templates in seq order and never a run's posts", async () => {
    const { world, runs } = await makeRunFixture(t.db);
    await repos.posts.upsertMany([template(world.id, 2, 1), template(world.id, 1, 3)]);
    await repos.posts.upsertMany([runPost(world.id, runs[0]?.id ?? "", 100001)]);

    const templates = await repos.posts.listTemplates(world.id);

    expect(templates.map((p) => [p.seq, p.runId, p.baseLikeCount])).toEqual([
      [1, null, 3],
      [2, null, 1],
    ]);
  });

  it("copies every template into the run once: same seq, round 0, counters and base likes", async () => {
    // Arrange
    const { world, runs } = await makeRunFixture(t.db);
    const [runA, runB] = runs.map((r) => r.id);
    if (!runA || !runB) throw new Error("runs missing");
    const [feed, forum] = await repos.posts.upsertMany([
      template(world.id, 1, 4),
      template(world.id, 2, 0, { platform: "forum", communitySlug: "gear-talk", title: "Which?" }),
    ]);

    // Act
    const inserted = await repos.posts.materializeSeeds(runA);
    const again = await repos.posts.materializeSeeds(runA);
    const copies = await repos.posts.list({ runId: runA, order: "asc", limit: 10 });

    // Assert
    expect([inserted, again]).toEqual([2, 0]);
    expect(
      copies.map((p) => [p.seq, p.round, p.kind, p.originPostId, p.likeCount, p.baseLikeCount]),
    ).toEqual([
      [1, 0, "seed", feed?.id, 4, 4],
      [2, 0, "seed", forum?.id, 0, 0],
    ]);
    expect(copies[1]).toMatchObject({
      platform: "forum",
      communitySlug: "gear-talk",
      title: "Which?",
    });
    expect(copies.every((p) => p.worldId === world.id && p.id !== p.originPostId)).toBe(true);
    expect(await repos.posts.list({ runId: runB, limit: 10 })).toEqual([]);
  });

  it("keeps a copy's synthetic likes through recounts and a resumed materialisation", async () => {
    // Arrange: a template with 4 initial likes, copied into the run.
    const { world, runs, agents } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    await repos.posts.upsertMany([template(world.id, 1, 4)]);
    await repos.posts.materializeSeeds(runId);
    const [copy] = await repos.posts.list({ runId, limit: 1 });
    if (!copy) throw new Error("copy missing");

    // Act
    await repos.posts.recountCounters(runId, [copy.id]);
    const [recounted] = await repos.posts.findByIds([copy.id]);
    const like = { runId, round: 1, postId: copy.id, agentId: agents[0]?.id ?? "" };
    await repos.posts.upsertReactions([like]);
    await repos.posts.recountCounters(runId, [copy.id]);
    await repos.posts.materializeSeeds(runId);
    const [liked] = await repos.posts.findByIds([copy.id]);

    // Assert
    expect(recounted).toMatchObject({ likeCount: 4, baseLikeCount: 4, engagement: 4 });
    expect(liked).toMatchObject({ likeCount: 5, baseLikeCount: 4, engagement: 5 });
  });

  it("takes a copy's base likes from the template's like_count (one source of truth)", async () => {
    const { world, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    await repos.posts.upsertMany([template(world.id, 1, 3, { baseLikeCount: 0 })]);

    await repos.posts.materializeSeeds(runId);
    const [copy] = await repos.posts.list({ runId, limit: 1 });

    expect(copy).toMatchObject({ likeCount: 3, baseLikeCount: 3 });
  });

  it("rewrites a template's base likes when the world build upserts it again", async () => {
    const { world } = await makeRunFixture(t.db);
    await repos.posts.upsertMany([template(world.id, 1, 2)]);

    await repos.posts.upsertMany([template(world.id, 1, 5)]);
    const [stored] = await repos.posts.listTemplates(world.id);

    expect(stored?.baseLikeCount).toBe(5);
  });

  it("copies a template at most once per run: posts_origin_uq is the conflict arbiter", async () => {
    // Arrange: a copy exists; the template's seq then changes, so the seq key no longer collides.
    const { world, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const [seed] = await repos.posts.upsertMany([template(world.id, 1, 1)]);
    await repos.posts.materializeSeeds(runId);
    await t.db.execute(sql`update posts set seq = 7 where id = ${seed?.id ?? ""}`);

    // Act
    const again = await repos.posts.materializeSeeds(runId);
    const copies = await repos.posts.list({ runId, limit: 10 });

    // Assert
    expect([again, copies.map((p) => [p.seq, p.originPostId])]).toEqual([0, [[1, seed?.id]]]);
    await expect(
      repos.posts.upsertMany([
        { ...template(world.id, 9, 0), runId, originPostId: seed?.id ?? "" },
      ]),
    ).rejects.toThrow();
  });

  it("refuses an unknown run, and an origin on anything but a run copy of a seed post", async () => {
    const { world, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const [seed] = await repos.posts.upsertMany([template(world.id, 1, 0)]);
    const originPostId = seed?.id ?? "";

    await expect(repos.posts.materializeSeeds(newId())).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      repos.posts.upsertMany([{ ...template(world.id, 2, 0), originPostId }]),
    ).rejects.toThrow();
    await expect(
      repos.posts.upsertMany([{ ...runPost(world.id, runId, 100001), originPostId }]),
    ).rejects.toThrow();
  });
});
