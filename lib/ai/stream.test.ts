import { describe, expect, it } from "vitest";

import { getEnv } from "@/lib/config/env";

import type { LlmCallRecord } from "./types";
import { createChatStreamer } from "./stream";

describe("streamChat (interview_chat, mock)", () => {
  it("streams the templated answer, records one ledger attempt and calls onEnd before the body ends", async () => {
    const records: LlmCallRecord[] = [];
    const ended: string[] = [];
    const streamer = createChatStreamer({ env: getEnv(), onCall: async (r) => void records.push(r) });
    const response = streamer.streamChat({
      purpose: "interview_chat", instructions: [{ text: "A", cache: true }], messages: [{ role: "user", content: "Would you buy it?" }], maxOutputTokens: 800, temperature: 0.8, promptVersion: "interview-chat@1",
      mockContext: { stanceText: "Leaning positive.", sentiment: 0.3, memorySummary: "Saw good reviews.", worldVariables: { price: 249 }, question: "Would you buy it?" }, mockSeedKey: "pws:7:mock:interview_chat:0:3",
      ref: { scenarioId: "00000000-0000-7000-8000-000000000001", refType: "interview", refId: "00000000-0000-7000-8000-000000000002", interviewId: "00000000-0000-7000-8000-000000000002" }, stepId: "route:/api/interviews",
      onEnd: async ({ text }) => void ended.push(text),
    });
    const body = await response.text();
    expect(body).toContain('"type":"text-delta"');
    expect([ended.length, ended[0]?.includes("Leaning positive.")]).toEqual([1, true]);
    expect(records.map((r) => [r.purpose, r.provider, r.status, r.costUsd, r.stepId])).toEqual([["interview_chat", "mock", "ok", 0, "route:/api/interviews"]]);
  });
});
