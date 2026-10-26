import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import { getEnv } from "@/lib/config/env";

import type { LlmCallRecord } from "./types";
import type { ModelResolver } from "./provider";
import { CHAT_ERROR_TEXT, createChatStreamer } from "./stream";

describe("streamChat (interview_chat, mock)", () => {
  it("streams the templated answer, records one ledger attempt and calls onEnd before the body ends", async () => {
    const records: LlmCallRecord[] = [];
    const ended: string[] = [];
    const streamer = createChatStreamer({
      env: getEnv(),
      onCall: async (r) => void records.push(r),
    });
    const response = streamer.streamChat({
      purpose: "interview_chat",
      instructions: [{ text: "A", cache: true }],
      messages: [{ role: "user", content: "Would you buy it?" }],
      maxOutputTokens: 800,
      temperature: 0.8,
      promptVersion: "interview-chat@1",
      mockContext: {
        stanceText: "Leaning positive.",
        sentiment: 0.3,
        memorySummary: "Saw good reviews.",
        worldVariables: { price: 249 },
        question: "Would you buy it?",
      },
      mockSeedKey: "pws:7:mock:interview_chat:0:3",
      ref: {
        scenarioId: "00000000-0000-7000-8000-000000000001",
        refType: "interview",
        refId: "00000000-0000-7000-8000-000000000002",
        interviewId: "00000000-0000-7000-8000-000000000002",
      },
      stepId: "route:/api/interviews",
      onEnd: async ({ text }) => void ended.push(text),
    });
    const body = await response.text();
    expect(body).toContain('"type":"text-delta"');
    expect([ended.length, ended[0]?.includes("Leaning positive.")]).toEqual([1, true]);
    expect(records.map((r) => [r.purpose, r.provider, r.status, r.costUsd, r.stepId])).toEqual([
      ["interview_chat", "mock", "ok", 0, "route:/api/interviews"],
    ]);
  });

  it("streams a live answer with system instructions as the instructions option and prices the final usage", async () => {
    const records: LlmCallRecord[] = [];
    const ended: { text: string; failed: boolean }[] = [];
    const usage = {
      inputTokens: { total: 1000, noCache: 100, cacheRead: 900, cacheWrite: undefined },
      outputTokens: { total: 50, text: 50, reasoning: undefined },
    };
    const model = new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: "stream-start" as const, warnings: [] },
            { type: "text-start" as const, id: "t" },
            { type: "text-delta" as const, id: "t", delta: "Maybe, " },
            { type: "text-delta" as const, id: "t", delta: "at $249." },
            { type: "text-end" as const, id: "t" },
            {
              type: "finish" as const,
              finishReason: { unified: "stop" as const, raw: "stop" },
              usage,
            },
          ],
        }),
      }),
    });
    const models: ModelResolver = {
      provider: "anthropic",
      modelId: () => "claude-haiku-5-5",
      languageModel: () => model,
    };
    const streamer = createChatStreamer({
      env: getEnv(),
      models,
      onCall: async (r) => void records.push(r),
    });
    const response = streamer.streamChat({
      purpose: "interview_chat",
      instructions: [{ text: "A", cache: true }],
      messages: [{ role: "user", content: "Hi" }],
      maxOutputTokens: 800,
      temperature: 0.8,
      promptVersion: "interview-chat@1",
      mockContext: {
        stanceText: "",
        sentiment: 0,
        memorySummary: "",
        worldVariables: {},
        question: "Hi",
      },
      mockSeedKey: "k",
      ref: {
        scenarioId: "00000000-0000-7000-8000-000000000001",
        refType: "interview",
        refId: "00000000-0000-7000-8000-000000000002",
        interviewId: "00000000-0000-7000-8000-000000000002",
      },
      onEnd: async (r) => void ended.push(r),
    });
    expect(await response.text()).toContain("Maybe, ");
    expect(ended).toEqual([{ text: "Maybe, at $249.", failed: false }]);
    expect(
      records.map((r) => [r.status, r.provider, r.cacheReadTokens, r.outputTokens, r.costUsd > 0]),
    ).toEqual([["ok", "anthropic", 900, 50, true]]);
  });

  it("on a provider failure records a failed attempt, tells onEnd, and sends only the generic error text", async () => {
    const records: LlmCallRecord[] = [];
    const ended: { text: string; failed: boolean }[] = [];
    const model = new MockLanguageModelV4({
      doStream: async () => {
        throw new Error("secret provider detail");
      },
    });
    const models: ModelResolver = {
      provider: "anthropic",
      modelId: () => "claude-haiku-5-5",
      languageModel: () => model,
    };
    const streamer = createChatStreamer({
      env: getEnv(),
      models,
      onCall: async (r) => void records.push(r),
    });
    const response = streamer.streamChat({
      purpose: "interview_chat",
      instructions: [{ text: "A", cache: true }],
      messages: [{ role: "user", content: "Hi" }],
      maxOutputTokens: 800,
      temperature: 0.8,
      promptVersion: "interview-chat@1",
      mockContext: {
        stanceText: "",
        sentiment: 0,
        memorySummary: "",
        worldVariables: {},
        question: "Hi",
      },
      mockSeedKey: "k",
      ref: {
        scenarioId: "00000000-0000-7000-8000-000000000001",
        refType: "interview",
        refId: "00000000-0000-7000-8000-000000000002",
        interviewId: "00000000-0000-7000-8000-000000000002",
      },
      onEnd: async (r) => void ended.push(r),
    });
    const body = await response.text();
    expect(body).toContain(CHAT_ERROR_TEXT);
    expect(body).not.toContain("secret provider detail");
    expect(ended).toEqual([{ text: "", failed: true }]);
    expect(records.map((r) => [r.status, r.costUsd])).toEqual([["failed", 0]]);
  });

  it("treats a stream that fails midway as a failed turn: no partial answer, the generic error text, a failed row", async () => {
    const records: LlmCallRecord[] = [];
    const ended: { text: string; failed: boolean }[] = [];
    const model = new MockLanguageModelV4({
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
    const models: ModelResolver = {
      provider: "anthropic",
      modelId: () => "claude-haiku-5-5",
      languageModel: () => model,
    };
    const streamer = createChatStreamer({
      env: getEnv(),
      models,
      onCall: async (r) => void records.push(r),
    });
    const response = streamer.streamChat({
      purpose: "interview_chat",
      instructions: [{ text: "A", cache: true }],
      messages: [{ role: "user", content: "Hi" }],
      maxOutputTokens: 800,
      temperature: 0.8,
      promptVersion: "interview-chat@1",
      mockContext: {
        stanceText: "",
        sentiment: 0,
        memorySummary: "",
        worldVariables: {},
        question: "Hi",
      },
      mockSeedKey: "k",
      ref: {
        scenarioId: "00000000-0000-7000-8000-000000000001",
        refType: "interview",
        refId: "00000000-0000-7000-8000-000000000002",
        interviewId: "00000000-0000-7000-8000-000000000002",
      },
      onEnd: async (r) => void ended.push(r),
    });
    const body = await response.text();
    expect([body.includes(CHAT_ERROR_TEXT), body.includes("secret provider detail")]).toEqual([
      true,
      false,
    ]);
    expect(ended).toEqual([{ text: "", failed: true }]);
    expect(records.map((r) => [r.status, r.completionText])).toEqual([["failed", null]]);
  });
});
