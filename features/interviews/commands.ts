import "server-only";

import { API_LIMITS } from "@/lib/config/limits";
import {
  getRepositories,
  requireRow,
  type Repositories,
  type RunRecord,
} from "@/lib/db/repositories";
import { answerInterview, createEngineContext } from "@/lib/engine";
import { InvalidStateError, LimitExceededError, NotFoundError } from "@/lib/utils/errors";

import type { ChatTurnBody } from "./schemas";

/** The interviewed replica (replicaIndex, default 0). */
export async function requireReplica(
  repos: Repositories,
  runGroupId: string,
  replicaIndex: number,
): Promise<RunRecord> {
  await requireRow(repos.runGroups.findById(runGroupId), "Run group");
  const runs = await repos.runs.listByGroup(runGroupId);
  const run = runs.find((candidate) => candidate.replicaIndex === replicaIndex);
  if (!run) throw new NotFoundError("Replica");
  return run;
}

export function assertStarted(run: RunRecord): void {
  if (run.currentRound < 1) {
    throw new InvalidStateError(
      "Interviews open after the first round has finished.",
      "run_not_started",
      run.status,
    );
  }
}

async function assertChatContinues(
  repos: Repositories,
  interviewId: string,
  owner: { readonly agentId: string; readonly runId: string },
): Promise<void> {
  const interview = await requireRow(repos.interviews.findById(interviewId), "Interview");
  if (
    interview.kind !== "chat" ||
    interview.agentId !== owner.agentId ||
    interview.runId !== owner.runId
  ) {
    throw new InvalidStateError(
      "This interview belongs to another agent or replica.",
      "interview_mismatch",
    );
  }
  const asked = interview.transcript.filter((turn) => turn.role === "user").length;
  const max = API_LIMITS.MAX_CHAT_TURNS;
  if (asked >= max) {
    throw new LimitExceededError(`A chat holds at most ${max} questions. Start a new interview.`, {
      limit: "MAX_CHAT_TURNS",
      max,
      actual: asked + 1,
    });
  }
}

/**
 * R26 - every check runs before the stream starts, so these failures are JSON envelopes (API.md section 4.1). The
 * engine repeats the 40-turn cap atomically; `signal` is the request's, so a closed connection stops the model call.
 */
export async function chatTurn(
  input: ChatTurnBody,
  signal: AbortSignal,
): Promise<{ readonly interviewId: string; readonly response: Response }> {
  const repos = await getRepositories();
  const run = await requireReplica(repos, input.runGroupId, input.replicaIndex);
  const agent = await repos.agents.findById(input.agentId);
  if (!agent || agent.worldId !== run.worldId) throw new NotFoundError("Agent");
  assertStarted(run);
  if (input.interviewId) {
    await assertChatContinues(repos, input.interviewId, { agentId: agent.id, runId: run.id });
  }
  return answerInterview(await createEngineContext(), {
    interviewId: input.interviewId,
    runId: run.id,
    runGroupId: input.runGroupId,
    agentId: agent.id,
    message: input.message,
    signal,
  });
}
