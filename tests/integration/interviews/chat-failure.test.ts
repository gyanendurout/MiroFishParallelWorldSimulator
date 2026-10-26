// tests/integration/interviews/chat-failure.test.ts — T2.10 gaps: a chat whose stream fails midway, and a replica with no settled round
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { ModelResolver } from "@/lib/ai/provider";
import { answerInterview, CHAT_ERROR_TEXT } from "@/lib/engine";
import { ConflictError } from "@/lib/utils/errors";

import { finishedGroupRecord, replicaSetup } from "../helpers/canonical";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

/** A live-looking model that streams a few words, then fails (the provider dropped the connection). */
const dropping = new MockLanguageModelV4({
  doStream: async () => ({
    stream: simulateReadableStream({
      chunks: [
        { type: "stream-start", warnings: [] },
        { type: "text-start", id: "t1" },
        { type: "text-delta", id: "t1", delta: "Maybe, if the" },
        { type: "error", error: new Error("secret provider detail") },
      ],
    }),
  }),
});
const models: ModelResolver = { provider: "anthropic", modelId: () => "claude-haiku-5-5", languageModel: () => dropping };

vi.mock("@/lib/ai/stream", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/stream")>();
  return { ...actual, createChatStreamer: (deps: Parameters<typeof actual.createChatStreamer>[0]) => actual.createChatStreamer({ ...deps, models }) };
});

describe("answerInterview failure paths (ENGINE §18.1, API R26)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("keeps the user turn, appends an empty agent turn flagged as an error and records a failed ledger row when the stream fails midway", async () => {
    const { group, runIds } = await finishedGroupRecord(t.ctx, { replicas: 1 });
    const runId = runIds[0] ?? "";
    const agent = (await t.ctx.repos.agents.listByWorld(group.worldId)).find((a) => a.actorRole === null);
    const { interviewId, response } = await answerInterview(t.ctx, { runId, runGroupId: group.id, agentId: agent?.id ?? "", message: "Would you buy it at $249?" });
    const body = await response.text();
    expect([body.includes(CHAT_ERROR_TEXT), body.includes("secret provider detail")]).toEqual([true, false]);
    const chat = await t.ctx.repos.interviews.findById(interviewId);
    expect(chat?.transcript.map((x) => [x.role, x.text, x.error ?? false])).toEqual([["user", "Would you buy it at $249?", false], ["agent", "", true]]);
    expect(await t.ctx.repos.llmCalls.sumByRef({ refType: "interview", refId: interviewId })).toMatchObject({ calls: 1 });
  });

  it("refuses a chat on a replica that has not settled a round (run_not_started)", async () => {
    const { runId, groupId } = await replicaSetup(t.ctx);
    const agent = (await t.ctx.repos.agents.listByWorld((await t.ctx.repos.runs.findById(runId))?.worldId ?? "")).find((a) => a.actorRole === null);
    const attempt = answerInterview(t.ctx, { runId, runGroupId: groupId, agentId: agent?.id ?? "", message: "Hello there" });
    await expect(attempt).rejects.toBeInstanceOf(ConflictError);
    await expect(attempt).rejects.toMatchObject({ details: { reason: "run_not_started" } });
  });
});
