import "server-only";

import { getEnv } from "@/lib/config/env";
import { API_LIMITS } from "@/lib/config/limits";
import {
  createOnce,
  getRepositories,
  requireRow,
  type InterviewRecord,
  type NewInterviewRecord,
  type Repositories,
  type RunRecord,
} from "@/lib/db/repositories";
import {
  answerInterview,
  createEngineContext,
  estimatePanel,
  nextPanelOrdinal,
  resolvePanelAgents,
} from "@/lib/engine";
import type { PanelQuestion, PanelSelection } from "@/lib/engine/schemas";
import { toInterviewSummaryDto, type InterviewSummaryDto } from "@/lib/engine/schemas/dto";
import { enqueueFailure, enqueueOrFail } from "@/lib/jobs/enqueue";
import { eventIds } from "@/lib/jobs/events";
import {
  ConflictError,
  InvalidStateError,
  LimitExceededError,
  NotFoundError,
  ValidationError,
  assertWithinLimit,
} from "@/lib/utils/errors";

import type { ChatTurnBody, CreatePanelBody, PanelSelectionInput } from "./schemas";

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

/* ---- R27 / R29: panels ---- */

type PanelEstimate = { readonly calls: number; readonly usd: number };
const ORDINAL_CONSTRAINT = "interviews_panel_ordinal_uq";
const ORDINAL_RETRIES = 3;
const PANEL_PROMPT_VERSION = "panel-answer@1";

function requestedAgents(selection: PanelSelectionInput): number {
  switch (selection.mode) {
    case "all":
      return 0;
    case "quota":
      return Object.values(selection.perSegment).reduce((sum, n) => sum + n, 0);
    case "random":
      return selection.k;
    case "agents":
      return selection.agentIds.length;
  }
}

/** The wire selection (API.md R27) as the engine's; a per-segment quota map is resolved on top of its uniform quota. */
function engineSelection(selection: PanelSelectionInput): PanelSelection {
  switch (selection.mode) {
    case "all":
      return { kind: "all" };
    case "random":
      return { kind: "random", count: selection.k };
    case "agents":
      return { kind: "agents", agentIds: selection.agentIds };
    case "quota":
      return {
        kind: "quota",
        perSegment: Math.max(1, ...Object.values(selection.perSegment)),
      };
  }
}

/** Keeps, per segment, the first `quota` agents in the engine's draw order (the same seeded shuffle, so a smaller quota is a prefix). */
export async function trimToQuota(
  repos: Pick<Repositories, "agents">,
  drawn: readonly string[],
  perSegment: Readonly<Record<string, number>>,
): Promise<string[]> {
  const byId = new Map((await repos.agents.findByIds(drawn)).map((agent) => [agent.id, agent]));
  const taken = new Map<string, number>();
  const kept: string[] = [];
  for (const id of drawn) {
    const agent = byId.get(id);
    if (!agent) continue;
    const segment = agent.segmentId ?? "none";
    const used = taken.get(segment) ?? 0;
    if (used >= (perSegment[segment] ?? 0)) continue;
    taken.set(segment, used + 1);
    kept.push(id);
  }
  return kept;
}

type PanelPlan = {
  readonly run: RunRecord;
  readonly agentIds: readonly string[];
  readonly selection: PanelSelection;
  readonly estimate: PanelEstimate;
};

async function resolveAgents(
  repos: Repositories,
  input: CreatePanelBody,
  run: RunRecord,
  ordinal: number,
): Promise<{ readonly agentIds: readonly string[]; readonly selection: PanelSelection }> {
  const ctx = await createEngineContext();
  const drawn = await resolvePanelAgents(ctx, {
    runId: run.id,
    selection: engineSelection(input.selection),
    ordinal,
  });
  if (input.selection.mode !== "quota") {
    return { agentIds: drawn, selection: engineSelection(input.selection) };
  }
  const agentIds = await trimToQuota(repos, drawn, input.selection.perSegment);
  return { agentIds, selection: { kind: "agents", agentIds } };
}

/** API.md R27: deterministic selection (ENGINE section 18.3), caps, and the estimate cap of ARCHITECTURE section 10.7 (PD-27). */
async function planPanel(
  repos: Repositories,
  input: CreatePanelBody,
  ordinal?: number,
): Promise<PanelPlan & { readonly ordinal: number }> {
  assertWithinLimit(
    "MAX_PANEL_QUESTIONS",
    input.questions.length,
    API_LIMITS.MAX_PANEL_QUESTIONS,
    "questions",
  );
  assertWithinLimit(
    "MAX_PANEL_AGENTS",
    requestedAgents(input.selection),
    API_LIMITS.MAX_PANEL_AGENTS,
    "agents",
  );
  const run = await requireReplica(repos, input.runGroupId, input.replicaIndex);
  assertStarted(run);
  const chosenOrdinal = ordinal ?? (await nextPanelOrdinal(await createEngineContext(), run.id));
  const { agentIds, selection } = await resolveAgents(repos, input, run, chosenOrdinal);
  if (agentIds.length === 0) {
    throw new ValidationError("The selection matches no agents.", { reason: "empty_selection" });
  }
  assertWithinLimit("MAX_PANEL_AGENTS", agentIds.length, API_LIMITS.MAX_PANEL_AGENTS, "agents");
  const estimate = estimatePanel({ agents: agentIds.length, questions: input.questions });
  assertWithinLimit(
    "MAX_REPLICA_COST_USD",
    estimate.usd,
    getEnv().MAX_REPLICA_COST_USD,
    "USD per panel",
  );
  return { run, agentIds, selection, estimate, ordinal: chosenOrdinal };
}

function newInterview(
  input: CreatePanelBody,
  plan: PanelPlan & { readonly ordinal: number },
): NewInterviewRecord {
  const questions: PanelQuestion[] = input.questions;
  return {
    scenarioId: plan.run.scenarioId,
    runGroupId: input.runGroupId,
    runId: plan.run.id,
    kind: "panel",
    status: "queued",
    agentId: null,
    title: input.title ?? "Panel",
    panel: {
      selection: plan.selection,
      questions,
      runId: plan.run.id,
      replicaIndex: input.replicaIndex,
    },
    agentIds: [...plan.agentIds],
    promptVersion: PANEL_PROMPT_VERSION,
    seed: plan.run.seed,
    seedOrdinal: plan.ordinal,
    requestId: input.requestId ?? null,
  };
}

function isOrdinalConflict(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  const text = [error, cause].map((e) => (e instanceof Error ? e.message : "")).join(" ");
  const constraint = (cause as { constraint?: unknown } | undefined)?.constraint;
  return text.includes(ORDINAL_CONSTRAINT) || constraint === ORDINAL_CONSTRAINT;
}

/** Inserts the queued panel; two panels created at once draw the same ordinal, the loser re-resolves with the next one. */
async function insertPanel(repos: Repositories, input: CreatePanelBody): Promise<InterviewRecord> {
  for (let attempt = 1; ; attempt += 1) {
    const plan = await planPanel(repos, input);
    try {
      return await repos.transaction(async (tx) => {
        const row = await tx.interviews.insert(newInterview(input, plan));
        await tx.jobEvents.appendStatus({
          scenarioId: row.scenarioId,
          refType: "interview",
          refId: row.id,
          from: null,
          to: "queued",
        });
        return row;
      });
    } catch (error) {
      if (!isOrdinalConflict(error)) throw error;
      if (attempt >= ORDINAL_RETRIES) {
        throw new ConflictError(
          "Several panels were started at once. Please try again in a moment.",
          "panel_ordinal_busy",
          undefined,
          { cause: error },
        );
      }
    }
  }
}

async function markPanelFailed(repos: Repositories, row: InterviewRecord): Promise<void> {
  await repos.transaction(async (tx) => {
    await tx.interviews.update(row.id, {
      status: "failed",
      error: enqueueFailure("The panel could not be started."),
    });
    await tx.jobEvents.appendStatus({
      scenarioId: row.scenarioId,
      refType: "interview",
      refId: row.id,
      from: row.status,
      to: "failed",
      reason: "job_enqueue_failed",
    });
  });
}

export type CreatePanelResult =
  | { readonly estimate: PanelEstimate }
  | {
      readonly interview: InterviewSummaryDto;
      readonly estimate: PanelEstimate;
      readonly replayed?: true;
    };

/** R27 - createPanel; event panel:<id>:1. `dryRun: true` returns `{ estimate }` and creates nothing (addendum G4). */
export async function createPanel(input: CreatePanelBody): Promise<CreatePanelResult> {
  const repos = await getRepositories();
  if (input.dryRun) return { estimate: (await planPanel(repos, input)).estimate };
  const { row, replayed } = await createOnce(
    input.requestId,
    (id) => repos.interviews.findByRequestId(id),
    () => insertPanel(repos, input),
  );
  const estimate = estimatePanel({
    agents: row.agentIds.length,
    questions: row.panel?.questions ?? [],
  });
  if (replayed) return { interview: toInterviewSummaryDto(row), estimate, replayed: true };
  await enqueueOrFail(
    {
      name: "interview/panel.requested",
      id: eventIds.panel(row.id, 1),
      data: { interviewId: row.id },
    },
    () => markPanelFailed(repos, row),
  );
  return { interview: toInterviewSummaryDto(row), estimate };
}

/** R29 - failed panel -> queued before the event is sent; the job skips agents that already answered; event panel:<id>:<attempt> (PD-16). */
export async function retryPanel(
  interviewId: string,
): Promise<{ readonly interview: InterviewSummaryDto }> {
  const repos = await getRepositories();
  const { row, attempt } = await repos.transaction(async (tx) => {
    const current = await requireRow(tx.interviews.lockForUpdate(interviewId), "Interview");
    if (current.kind !== "panel" || current.status !== "failed") {
      throw new InvalidStateError(
        "Only a failed panel can be retried.",
        "not_retryable",
        current.status,
      );
    }
    const updated = await tx.interviews.update(interviewId, { status: "queued", error: null });
    await tx.jobEvents.appendStatus({
      scenarioId: current.scenarioId,
      refType: "interview",
      refId: interviewId,
      from: "failed",
      to: "queued",
      reason: "retry",
    });
    const retries = await tx.jobEvents.countStatus({
      refType: "interview",
      refId: interviewId,
      reason: "retry",
    });
    return { row: updated, attempt: retries + 1 };
  });
  await enqueueOrFail(
    {
      name: "interview/panel.requested",
      id: eventIds.panel(interviewId, attempt),
      data: { interviewId },
    },
    () => markPanelFailed(repos, row),
  );
  return { interview: toInterviewSummaryDto(row) };
}
