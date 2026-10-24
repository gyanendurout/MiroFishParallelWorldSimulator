import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { answerInterview } from "@/lib/engine/interview/chat";
import { ConflictError, LimitExceededError } from "@/lib/utils/errors";

import { finishedGroupRecord } from "../helpers/canonical";
import { runDigest } from "../helpers/run-replica";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("answerInterview (ENGINE §18.1, API R26; invariant 10)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("creates the chat, streams the answer, appends both turns and never changes the run", async () => {
    const { group, runIds } = await finishedGroupRecord(t.ctx, { replicas: 1 });
    const runId = runIds[0] ?? "";
    const agent = (await t.ctx.repos.agents.listByWorld(group.worldId)).find((a) => a.actorRole === null);
    const [before, runBefore] = [await runDigest(t.ctx, runId), await t.ctx.repos.runs.findById(runId)];
    const first = await answerInterview(t.ctx, { runId, runGroupId: group.id, agentId: agent?.id ?? "", message: "Would you buy it at $249?" });
    expect((await first.response.text()).length).toBeGreaterThan(0);
    const chat = await t.ctx.repos.interviews.findById(first.interviewId);
    expect([chat?.kind, chat?.status, chat?.transcript.map((x) => x.role)]).toEqual(["chat", "active", ["user", "agent"]]);
    expect(chat?.transcript[1]?.text.length).toBeGreaterThan(0);
    const second = await answerInterview(t.ctx, { interviewId: first.interviewId, runId, runGroupId: group.id, agentId: agent?.id ?? "", message: "Why?" });
    await second.response.text();
    expect((await t.ctx.repos.interviews.findById(first.interviewId))?.transcript).toHaveLength(4);
    expect(await t.ctx.repos.llmCalls.sumByRef({ refType: "interview", refId: first.interviewId })).toEqual({ costUsd: 0, calls: 2 });
    expect([await runDigest(t.ctx, runId), (await t.ctx.repos.runs.findById(runId))?.llmCallCount]).toEqual([before, runBefore?.llmCallCount]);
    await expect(answerInterview(t.ctx, { interviewId: first.interviewId, runId, runGroupId: group.id, agentId: "00000000-0000-7000-8000-000000000000", message: "Hi" })).rejects.toBeInstanceOf(ConflictError);
    const turns = Array.from({ length: 40 }, (_, i) => ({ id: `u${i}`, role: "user" as const, text: "q", at: "2026-01-01T00:00:00.000Z" }));
    await t.ctx.repos.interviews.appendTurns(first.interviewId, turns);
    await expect(answerInterview(t.ctx, { interviewId: first.interviewId, runId, runGroupId: group.id, agentId: agent?.id ?? "", message: "One more" })).rejects.toBeInstanceOf(LimitExceededError);
    expect((await t.ctx.repos.interviews.findById(first.interviewId))?.costUsd).toBe(0);
  });
});
