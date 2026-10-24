/**
 * TEMPORARY contract stub for R26 (`POST /api/interviews`, Lane B T3.3): the same wire format (AI SDK UI message
 * stream over SSE, `x-pws-interview-id` header, JSON envelope errors before the stream) for `fx-` agents under
 * USE_FIXTURES. The chat hook points here only for fixture agents. Remove with the fixtures (T4.7.5).
 */
import { createUIMessageStreamResponse, type UIMessageChunk } from "ai";
import { z } from "zod";

import { FIXTURE_CHAT_ID } from "@/features/interviews/fixtures";
import { getEnv } from "@/lib/config/env";
import { toApiError } from "@/lib/utils/api";
import { NotFoundError, ValidationError } from "@/lib/utils/errors";

const MAX_MESSAGE_CHARS = 2000;
const WORD_DELAY_MS = 25;
const FAIL_MARKER = "[fail]";
const GENERIC_STREAM_ERROR = "The agent could not answer. Try again.";
const REPLY =
  "Honestly? I would want to hit it first. A demo day, or a friend who owns one, would settle it for me faster than any spec sheet.";

const Body = z.object({
  interviewId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
  runGroupId: z.string().min(1),
  replicaIndex: z.int().min(0).max(6).default(0),
  agentId: z.string().min(1),
  message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
});

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function replyStream(message: string): ReadableStream<UIMessageChunk> {
  const fails = message.includes(FAIL_MARKER);
  const words = REPLY.split(" ");
  return new ReadableStream<UIMessageChunk>({
    async start(controller) {
      controller.enqueue({ type: "start" });
      controller.enqueue({ type: "start-step" });
      controller.enqueue({ type: "text-start", id: "t" });
      for (const [index, word] of words.entries()) {
        if (fails && index === 3) {
          controller.enqueue({ type: "error", errorText: GENERIC_STREAM_ERROR });
          controller.close();
          return;
        }
        controller.enqueue({ type: "text-delta", id: "t", delta: index === 0 ? word : ` ${word}` });
        await pause(WORD_DELAY_MS);
      }
      controller.enqueue({ type: "text-end", id: "t" });
      controller.enqueue({ type: "finish-step" });
      controller.enqueue({ type: "finish" });
      controller.close();
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  try {
    if (!getEnv().USE_FIXTURES) throw new NotFoundError("Route");
    const parsed = Body.safeParse(await request.json().catch(() => null));
    if (!parsed.success || !parsed.data.agentId.startsWith("fx-")) {
      throw new ValidationError("Some fields need attention.", {
        issues: [{ path: "agentId", message: "Fixture agents only", code: "custom" }],
      });
    }
    const interviewId = parsed.data.interviewId ?? FIXTURE_CHAT_ID;
    return createUIMessageStreamResponse({
      stream: replyStream(parsed.data.message),
      headers: { "x-pws-interview-id": interviewId },
    });
  } catch (error) {
    const { status, body } = toApiError(error);
    return Response.json(body, { status });
  }
}
