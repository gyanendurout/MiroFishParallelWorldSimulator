import { createLlmCallRecorder } from "@/lib/ai/calls";
import { buildInterviewInstructions, PROMPT_VERSION } from "@/lib/ai/prompts/interview-chat";
import { createChatStreamer } from "@/lib/ai/stream";
import type { InterviewRecord } from "@/lib/db/repositories";
import type { ChatTurn } from "@/lib/engine/schemas";
import { ConflictError, LimitExceededError } from "@/lib/utils/errors";
import { newId } from "@/lib/utils/ids";

import { callSettings } from "../calls";
import { ledgerSink, type EngineContext } from "../context";
import { must } from "../guards";
import { streamKey } from "../random";
import { interviewBlockC, loadInterviewSubject, type InterviewSubject } from "./context";

const HISTORY_TURNS = 12;
const MAX_USER_TURNS = 40;
export const CHAT_STEP_ID = "route:/api/interviews";
type ChatInput = { readonly interviewId?: string; readonly runId: string; readonly runGroupId: string; readonly agentId: string; readonly message: string };

async function openChat(ctx: EngineContext, input: ChatInput, subject: InterviewSubject): Promise<InterviewRecord> {
  if (input.interviewId) {
    const chat = must(await ctx.repos.interviews.findById(input.interviewId), "Interview");
    if (chat.kind !== "chat" || chat.agentId !== input.agentId || chat.runId !== input.runId) throw new ConflictError("This interview belongs to another agent or replica", "interview_mismatch");
    return chat;
  }
  const run = subject.scope.run;
  return ctx.repos.transaction(async (tx) => {
    const row = await tx.interviews.insert({ scenarioId: run.scenarioId, runGroupId: input.runGroupId, runId: run.id, kind: "chat", status: "active", agentId: input.agentId, title: subject.agent.name, promptVersion: PROMPT_VERSION, seed: run.seed });
    await tx.jobEvents.appendStatus({ scenarioId: row.scenarioId, refType: "interview", refId: row.id, from: null, to: "active" });
    return row;
  });
}

async function loadSubject(ctx: EngineContext, input: ChatInput): Promise<InterviewSubject> {
  const run = must(await ctx.repos.runs.findById(input.runId), "Run");
  if (run.runGroupId !== input.runGroupId) throw new ConflictError("The replica is not part of this run group", "interview_mismatch");
  if (run.currentRound === 0) throw new ConflictError("The replica has not settled a round yet", "run_not_started");
  return loadInterviewSubject(ctx, { runId: run.id, agentId: input.agentId }).catch(() => {
    throw new ConflictError("This agent is not part of the replica's world", "interview_mismatch");
  });
}

/**
 * Facade (API R26): creates the chat on the first message, appends the user turn and streams the agent's answer; the stream's
 * end appends the agent turn after its ledger row (D54: owned by the interview, never by the run).
 */
export async function answerInterview(ctx: EngineContext, input: ChatInput): Promise<{ interviewId: string; response: Response }> {
  const subject = await loadSubject(ctx, input);
  const chat = await openChat(ctx, input, subject);
  const userTurns = chat.transcript.filter((t) => t.role === "user").length;
  if (userTurns >= MAX_USER_TURNS) throw new LimitExceededError("This chat has reached its message limit", { limit: "chat_user_turns", max: MAX_USER_TURNS, actual: userTurns });
  const user: ChatTurn = { id: newId(), role: "user", text: input.message.trim(), at: ctx.clock.now().toISOString() };
  await ctx.repos.interviews.appendTurns(chat.id, [user]);
  const run = subject.scope.run;
  const streamer = createChatStreamer({ env: ctx.env, onCall: createLlmCallRecorder(ledgerSink(ctx.repos), { logPrompts: ctx.env.LOG_PROMPTS }) });
  const response = streamer.streamChat({
    ...callSettings(ctx.env, "interview_chat"), purpose: "interview_chat", promptVersion: PROMPT_VERSION,
    messages: [...chat.transcript, user].slice(-HISTORY_TURNS - 1).map((t) => ({ role: t.role === "user" ? ("user" as const) : ("assistant" as const), content: t.text })),
    instructions: buildInterviewInstructions({ blockA: subject.blocks[0], blockB: subject.blocks[1], blockC: interviewBlockC(subject) }),
    ref: { scenarioId: run.scenarioId, refType: "interview", refId: chat.id, interviewId: chat.id }, stepId: CHAT_STEP_ID,
    mockContext: { stanceText: subject.state.stanceText, sentiment: subject.state.sentiment, memorySummary: subject.summary ?? "", worldVariables: run.worldVars, question: user.text },
    mockSeedKey: streamKey(run.seed, "mock", "interview_chat", userTurns, subject.agent.index),
    onEnd: async ({ text }) => {
      await ctx.repos.interviews.appendTurns(chat.id, [{ id: newId(), role: "agent", text, at: ctx.clock.now().toISOString() }]);
    },
  });
  return { interviewId: chat.id, response };
}
