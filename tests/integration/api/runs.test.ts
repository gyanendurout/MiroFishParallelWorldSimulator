import { beforeAll, describe, expect, it } from "vitest";

import { GET as agentStates } from "@/app/api/runs/[id]/agent-states/route";
import { GET as posts } from "@/app/api/runs/[id]/posts/route";
import { GET as rounds } from "@/app/api/runs/[id]/rounds/route";
import { GET as getRun } from "@/app/api/runs/[id]/route";
import type { AgentStateDto, RunViewDto } from "@/features/runs/queries";
import type { NarrativeDto, PostDto, RoundDto } from "@/lib/engine/schemas/dto";
import type { Page } from "@/lib/utils/pagination";

import { setupApiDatabase } from "../helpers/api-db";
import { finishedRunGroup } from "../helpers/fixtures";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase("all");
let runId = "";
beforeAll(async () => {
  ({ runId } = await finishedRunGroup());
});
const postsOf = async (query: Record<string, string | number>) =>
  dataOf<Page<PostDto>>(await call(posts, "", { params: { id: runId }, query }));
const descending = (seqs: readonly number[]) =>
  seqs.every((seq, i) => i === 0 || seq < (seqs[i - 1] ?? Infinity));

describe("GET /api/runs/:id (R19)", () => {
  it("returns the replica, its latest settled round and the log tail, with 304 on repeat", async () => {
    const res = await call(getRun, "", { params: { id: runId } });
    const view = dataOf<RunViewDto>(res);
    expect(view.run).toMatchObject({
      status: "completed",
      currentRound: 2,
      totalRounds: 2,
      cancelRequested: false,
    });
    expect(view.latestRound).toMatchObject({ round: 2, simLabel: "Day 1 · 21:00" });
    expect(view.logs.items.length).toBeGreaterThan(0);
    const tail = dataOf<RunViewDto>(
      await call(getRun, "", { params: { id: runId }, query: { logsAfter: view.logs.lastSeq } }),
    );
    expect([tail.logs.items.length, tail.logs.lastSeq]).toEqual([0, view.logs.lastSeq]);
    expect(
      dataOf<RunViewDto>(await call(getRun, "", { params: { id: runId }, query: { logLimit: 1 } }))
        .logs.items,
    ).toHaveLength(1);
    expect(
      (
        await call(getRun, "", {
          params: { id: runId },
          headers: { "if-none-match": res.headers.get("etag") ?? "" },
        })
      ).status,
    ).toBe(304);
    errorOf(
      await call(getRun, "", { params: { id: runId }, query: { logLimit: 201 } }),
      400,
      "VALIDATION",
    );
  });
});

describe("GET /api/runs/:id/rounds (R20)", () => {
  it("lists rounds 0..2 with metrics, strips bySegment on request and returns narratives", async () => {
    const all = dataOf<{ rounds: RoundDto[]; narratives: NarrativeDto[] }>(
      await call(rounds, "", { params: { id: runId } }),
    );
    expect(all.rounds.map((round) => [round.round, round.status])).toEqual([
      [0, "settled"],
      [1, "settled"],
      [2, "settled"],
    ]);
    expect(all.rounds[1]?.metrics).toHaveProperty("bySegment");
    const slim = dataOf<{ rounds: RoundDto[] }>(
      await call(rounds, "", { params: { id: runId }, query: { segments: "0", from: 1 } }),
    );
    expect(slim.rounds.map((round) => round.round)).toEqual([1, 2]);
    expect(slim.rounds[0]?.metrics).not.toHaveProperty("bySegment");
    expect(Array.isArray(all.narratives)).toBe(true);
  });
});

describe("GET /api/runs/:id/posts (R21)", () => {
  it("pages the replica's seed posts (round=0) by seq desc with an opaque cursor", async () => {
    const first = await postsOf({ round: 0, limit: 4 });
    expect(first.items).toHaveLength(4);
    expect(first.items.every((post) => post.kind === "seed")).toBe(true);
    const second = await postsOf({ round: 0, limit: 4, cursor: first.nextCursor ?? "" });
    expect(descending([...first.items, ...second.items].map((post) => post.seq))).toBe(true);
    expect((await postsOf({ round: 0, order: "asc", limit: 1 })).items[0]?.seq).toBeLessThan(
      first.items[0]?.seq ?? 0,
    );
  });

  it("filters run posts, serves live mode and threads, and shapes authors", async () => {
    const feed = await postsOf({ platform: "feed", limit: 200 });
    expect(feed.items.every((post) => post.platform === "feed")).toBe(true);
    expect(descending(feed.items.map((post) => post.seq))).toBe(true);
    const live = await postsOf({ afterSeq: 0 });
    expect(live.items.map((post) => post.seq)).toEqual(
      live.items.map((post) => post.seq).toSorted((a, b) => a - b),
    );
    expect(live.nextCursor).toBeNull();
    const root = (await postsOf({ round: 0, limit: 1 })).items[0];
    const thread = await postsOf({ threadId: root?.id ?? "" });
    expect(thread.items[0]?.id).toBe(root?.id);
    expect(root?.author).toMatchObject({
      agentId: expect.any(String),
      handle: expect.stringMatching(/^@/),
    });
    errorOf(
      await call(posts, "", { params: { id: runId }, query: { cursor: "bad" } }),
      400,
      "VALIDATION",
    );
    errorOf(
      await call(posts, "", {
        params: { id: runId },
        query: { threadId: "0192f1c4-0000-7000-8000-000000000999" },
      }),
      404,
      "NOT_FOUND",
    );
  });

  it("serves forum thread titles on thread roots", async () => {
    const forum = await postsOf({ platform: "forum", limit: 200 });
    const roots = forum.items.filter((post) => post.parentPostId === null);
    expect(roots.length).toBeGreaterThan(0);
    expect(roots.every((post) => post.title === undefined || typeof post.title === "string")).toBe(
      true,
    );
  });
});

describe("GET /api/runs/:id/agent-states (G11)", () => {
  it("pages the final state of every agent by index and accepts a round number", async () => {
    const first = dataOf<Page<AgentStateDto>>(
      await call(agentStates, "", { params: { id: runId }, query: { round: "final", limit: 8 } }),
    );
    expect(first.items).toHaveLength(8);
    expect(first.items[0]).toEqual({
      agentId: expect.any(String),
      segmentId: expect.any(String),
      awareness: expect.any(Number),
      sentiment: expect.any(Number),
      intent: expect.any(Number),
      stanceText: expect.any(String),
    });
    const second = dataOf<Page<AgentStateDto>>(
      await call(agentStates, "", {
        params: { id: runId },
        query: { limit: 8, cursor: first.nextCursor ?? "" },
      }),
    );
    expect(second.items[0]?.agentId).not.toBe(first.items[0]?.agentId);
    const baseline = dataOf<Page<AgentStateDto>>(
      await call(agentStates, "", { params: { id: runId }, query: { round: 0, limit: 200 } }),
    );
    expect(baseline.items.length).toBeGreaterThanOrEqual(20);
    errorOf(
      await call(agentStates, "", { params: { id: runId }, query: { round: "" } }),
      400,
      "VALIDATION",
    );
    errorOf(
      await call(agentStates, "", { params: { id: runId }, query: { round: "later" } }),
      400,
      "VALIDATION",
    );
  });
});
