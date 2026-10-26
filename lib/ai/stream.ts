import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,
  type LanguageModelUsage,
  type ModelMessage,
  type UIMessageStreamWriter,
} from "ai";

import type { Env } from "@/lib/config/env";
import { PURPOSE_SETTINGS, acceptsSampling } from "@/lib/config/models";
import { createLogger } from "@/lib/utils/logger";
import { createRng } from "@/lib/utils/rng";

import { costOf, priceFor } from "./cost";
import { mockChatAnswer, type InterviewChatMock } from "./mock";
import {
  createModelResolver,
  providerOptionsFor,
  toSystemMessages,
  type ModelResolver,
} from "./provider";
import { classifyError } from "./retry";
import type { CallRef, LlmCallRecord, OnLlmCall, SystemBlock } from "./types";

export interface StreamChatArgs {
  readonly purpose: "interview_chat";
  readonly modelId?: string;
  readonly instructions: readonly SystemBlock[];
  readonly messages: readonly { readonly role: "user" | "assistant"; readonly content: string }[];
  readonly maxOutputTokens: number;
  readonly temperature: number;
  readonly promptVersion: string;
  readonly mockContext: InterviewChatMock;
  readonly mockSeedKey: string;
  readonly ref: CallRef;
  readonly stepId?: string;
  /** Runs after the ledger row, before the stream closes (the caller stores the agent turn). */
  readonly onEnd: (result: { readonly text: string; readonly failed: boolean }) => Promise<void>;
  /** Client disconnect / step deadline: aborts the provider call (the ledger row is still written). */
  readonly signal?: AbortSignal;
}
export interface ChatStreamer {
  streamChat(args: StreamChatArgs): Response;
}

const log = createLogger("ai.stream");
/** API R26: the generic mid-stream failure text (provider details never reach the client). */
export const CHAT_ERROR_TEXT = "The agent could not answer. Try again.";
const tokens = (chars: number): number => Math.ceil(chars / 4);
const promptOf = (args: StreamChatArgs): string =>
  `${args.instructions.map((b) => b.text).join("\n\n")}\n\n${JSON.stringify(args.messages)}`;

/** The same token split as structuredCall's ledger rows (lib/ai/structured.ts). */
function usageOf(usage: LanguageModelUsage | undefined) {
  const cacheRead = usage?.inputTokenDetails?.cacheReadTokens ?? 0;
  const cacheWrite = usage?.inputTokenDetails?.cacheWriteTokens ?? 0;
  const uncached =
    usage?.inputTokenDetails?.noCacheTokens ??
    Math.max(0, (usage?.inputTokens ?? 0) - cacheRead - cacheWrite);
  return {
    inputTokens: uncached,
    cacheReadTokens: cacheRead,
    cacheWriteTokens: cacheWrite,
    outputTokens: usage?.outputTokens ?? 0,
    reasoningTokens: usage?.outputTokenDetails?.reasoningTokens ?? null,
  };
}

function writeText(writer: UIMessageStreamWriter, text: string): void {
  writer.write({ type: "text-start", id: "answer" });
  writer.write({ type: "text-delta", id: "answer", delta: text });
  writer.write({ type: "text-end", id: "answer" });
}

const header = (args: StreamChatArgs, provider: string, model: string) => ({
  ref: args.ref,
  stepId: args.stepId ?? null,
  role: PURPOSE_SETTINGS[args.purpose].role,
  purpose: args.purpose,
  provider,
  model,
  promptVersion: args.promptVersion,
  attempt: 1 as const,
});

/** Mock path (ENGINE §19 interview_chat): Phase 1's templated answer, cost 0, synthetic usage. */
async function mockChat(
  args: StreamChatArgs,
  writer: UIMessageStreamWriter,
): Promise<{ text: string; record: LlmCallRecord }> {
  const text = mockChatAnswer(args.mockContext, createRng(args.mockSeedKey));
  writeText(writer, text);
  const prompt = promptOf(args);
  return {
    text,
    record: {
      ...header(args, "mock", "mock"),
      status: "ok",
      inputTokens: tokens(prompt.length),
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: tokens(text.length),
      reasoningTokens: null,
      costUsd: 0,
      latencyMs: 0,
      finishReason: "stop",
      errorCode: null,
      promptText: prompt,
      completionText: text,
    },
  };
}

/** Live path: streamText on the role's model; one ledger row with the final usage (or the error). */
async function liveChat(
  env: Env,
  models: ModelResolver,
  args: StreamChatArgs,
  writer: UIMessageStreamWriter,
): Promise<{ text: string; record: LlmCallRecord }> {
  const modelId = models.modelId(PURPOSE_SETTINGS[args.purpose].role, args.modelId);
  const started = Date.now();
  const messages: ModelMessage[] = args.messages.map((m) => ({ role: m.role, content: m.content }));
  const priced = priceFor(modelId, env.AI_MODEL_PRICES_JSON).price;
  const base = {
    ...header(args, models.provider, modelId),
    promptText: promptOf(args),
    latencyMs: 0,
  };
  try {
    // A provider error mid-stream does not reject result.text (it resolves with the partial text): remember it here.
    const failure: { error?: unknown } = {};
    const result = streamText({
      onError: ({ error }) => void (failure.error = error),
      model: models.languageModel(modelId),
      instructions: toSystemMessages(args.instructions, models.provider),
      messages,
      maxOutputTokens: args.maxOutputTokens,
      ...(acceptsSampling(modelId) ? { temperature: args.temperature } : {}),
      providerOptions: providerOptionsFor(models.provider, args.purpose, modelId),
      ...(args.signal ? { abortSignal: args.signal } : {}),
    });
    writer.merge(result.toUIMessageStream({ onError: () => CHAT_ERROR_TEXT }));
    const [text, usage, finishReason] = await Promise.all([
      result.text,
      result.usage,
      result.finishReason,
    ]);
    const counted = usageOf(usage);
    const latencyMs = Date.now() - started;
    if (failure.error !== undefined || finishReason === "error") {
      // The partial answer is not kept as the agent's turn; the tokens already streamed are still paid for.
      const errorCode = classifyError(
        failure.error ?? new Error("stream ended with an error"),
        Date.now,
      ).code;
      return {
        text: "",
        record: {
          ...base,
          ...counted,
          status: "failed",
          costUsd: costOf(counted, priced),
          latencyMs,
          finishReason,
          errorCode,
          completionText: null,
        },
      };
    }
    return {
      text,
      record: {
        ...base,
        ...counted,
        status: "ok",
        costUsd: costOf(counted, priced),
        latencyMs,
        finishReason,
        errorCode: null,
        completionText: text,
      },
    };
  } catch (error) {
    return {
      text: "",
      record: {
        ...base,
        ...usageOf(undefined),
        status: "failed",
        costUsd: 0,
        latencyMs: Date.now() - started,
        finishReason: null,
        errorCode: classifyError(error, Date.now).code,
        completionText: null,
      },
    };
  }
}

/** One streamer per request (like createAiClient): the ledger row goes to `onCall` before `onEnd`, both before the body closes. */
export function createChatStreamer(deps: {
  readonly env: Env;
  readonly onCall: OnLlmCall;
  readonly models?: ModelResolver;
}): ChatStreamer {
  const models = deps.models ?? createModelResolver(deps.env);
  return {
    streamChat: (args) =>
      createUIMessageStreamResponse({
        stream: createUIMessageStream({
          onError: () => CHAT_ERROR_TEXT,
          execute: async ({ writer }) => {
            const out =
              models.provider === "mock"
                ? await mockChat(args, writer)
                : await liveChat(deps.env, models, args, writer);
            const failed = out.record.status !== "ok";
            await deps
              .onCall(out.record)
              .catch((error: unknown) =>
                log.error("chat ledger write failed", {
                  error: error instanceof Error ? error.message : "unknown",
                }),
              );
            await args.onEnd({ text: out.text, failed });
            if (failed) throw new Error(CHAT_ERROR_TEXT);
          },
        }),
      }),
  };
}
