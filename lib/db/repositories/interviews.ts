import { and, desc, eq, inArray, sql } from "drizzle-orm";

import {
  ErrorInfoSchema,
  JobProgressSchema,
  type ErrorInfo,
  type JobProgress,
} from "@/lib/engine/schemas/common";
import type { InterviewStatus } from "@/lib/engine/schemas/enums";
import {
  ChatTurnSchema,
  PanelAnswerRecordSchema,
  PanelDefinitionSchema,
  PanelResultsSchema,
  type ChatTurn,
  type PanelAnswerRecord,
  type PanelDefinition,
  type PanelResults,
} from "@/lib/engine/schemas/interview";
import { NotFoundError } from "@/lib/utils/errors";

import type { Database } from "../client";
import { interviews } from "../schema";
import { INTERVIEW_TRANSITIONS, assertTransition } from "../transitions";
import { firstOrThrow, parseForWrite, parseJson, parseOptional } from "./helpers";
import { appendStatusChange } from "./job-events";

type Row = typeof interviews.$inferSelect;
export type InterviewRecord = Omit<
  Row,
  "panel" | "transcript" | "answers" | "results" | "error"
> & {
  readonly panel: PanelDefinition | null;
  readonly transcript: ChatTurn[];
  readonly answers: PanelAnswerRecord[];
  readonly results: PanelResults | null;
  readonly error: ErrorInfo | null;
};
export type NewInterviewRecord = Pick<
  typeof interviews.$inferInsert,
  | "scenarioId"
  | "runGroupId"
  | "runId"
  | "kind"
  | "status"
  | "agentId"
  | "title"
  | "panel"
  | "agentIds"
  | "promptVersion"
  | "seed"
  | "seedOrdinal"
  | "requestId"
  | "modelIds"
>;
/** Raw update: no state-machine check and no status event (use transitionInterview for those). */
export interface InterviewPatch {
  readonly status?: InterviewStatus;
  readonly error?: ErrorInfo | null;
  readonly answers?: PanelAnswerRecord[];
  readonly results?: PanelResults;
  readonly progress?: JobProgress;
  readonly costUsd?: number;
}

function toInterview(row: Row): InterviewRecord {
  return {
    ...row,
    panel: parseOptional(PanelDefinitionSchema, row.panel, "interviews.panel"),
    transcript: parseJson(ChatTurnSchema.array(), row.transcript, "interviews.transcript"),
    answers: parseJson(PanelAnswerRecordSchema.array(), row.answers, "interviews.answers"),
    results: parseOptional(PanelResultsSchema, row.results, "interviews.results"),
    error: parseOptional(ErrorInfoSchema, row.error, "interviews.error"),
    progress: parseOptional(JobProgressSchema, row.progress, "interviews.progress"),
  };
}

export async function createInterview(
  db: Database,
  input: NewInterviewRecord,
): Promise<InterviewRecord> {
  const panel = input.panel ? { panel: parseForWrite(PanelDefinitionSchema, input.panel) } : {};
  return toInterview(
    firstOrThrow(
      await db
        .insert(interviews)
        .values({ ...input, ...panel })
        .returning(),
      "Interview",
    ),
  );
}

export async function getInterview(db: Database, id: string): Promise<InterviewRecord | null> {
  const [row] = await db.select().from(interviews).where(eq(interviews.id, id));
  return row ? toInterview(row) : null;
}

export interface InterviewHeader {
  readonly id: string;
  readonly scenarioId: string;
  readonly runId: string;
  readonly status: InterviewStatus;
  readonly progress: JobProgress | null;
}

/** Id, owners, status and progress only: job progress writes never parse transcripts or answers. */
export async function getInterviewHeader(
  db: Database,
  id: string,
): Promise<InterviewHeader | null> {
  const [row] = await db
    .select({
      id: interviews.id,
      scenarioId: interviews.scenarioId,
      runId: interviews.runId,
      status: interviews.status,
      progress: interviews.progress,
    })
    .from(interviews)
    .where(eq(interviews.id, id));
  if (!row) return null;
  return {
    ...row,
    progress: parseOptional(JobProgressSchema, row.progress, "interviews.progress"),
  };
}

/**
 * Job progress in one conditional UPDATE: written only while the interview is in one of `statuses`.
 * Returns the header, or null when the interview is missing or in another status; transcripts and
 * answers are neither read nor parsed.
 */
export async function setInterviewProgress(
  db: Database,
  id: string,
  progress: JobProgress,
  statuses: readonly InterviewStatus[],
): Promise<InterviewHeader | null> {
  const checked = parseForWrite(JobProgressSchema, progress);
  const [row] = await db
    .update(interviews)
    .set({ progress: checked })
    .where(and(eq(interviews.id, id), inArray(interviews.status, [...statuses])))
    .returning({
      id: interviews.id,
      scenarioId: interviews.scenarioId,
      runId: interviews.runId,
      status: interviews.status,
    });
  return row ? { ...row, progress: checked } : null;
}

/** The interview row locked for the rest of the transaction (R29 retry). */
export async function lockInterview(db: Database, id: string): Promise<InterviewRecord | null> {
  const [row] = await db.select().from(interviews).where(eq(interviews.id, id)).for("update");
  return row ? toInterview(row) : null;
}

/** A completed panel of the group with a PSM or Gabor-Granger result (R22 `price_sensitivity` guard). */
export async function hasCompletedPricePanel(db: Database, runGroupId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: interviews.id })
    .from(interviews)
    .where(
      and(
        eq(interviews.runGroupId, runGroupId),
        eq(interviews.kind, "panel"),
        eq(interviews.status, "completed"),
        sql`((${interviews.results} -> 'psm') is not null or (${interviews.results} -> 'gaborGranger') is not null)`,
      ),
    )
    .limit(1);
  return row !== undefined;
}

export async function findInterviewByRequestId(
  db: Database,
  requestId: string,
): Promise<InterviewRecord | null> {
  const [row] = await db.select().from(interviews).where(eq(interviews.requestId, requestId));
  return row ? toInterview(row) : null;
}

export async function listInterviewsByScenario(
  db: Database,
  scenarioId: string,
): Promise<InterviewRecord[]> {
  const rows = await db
    .select()
    .from(interviews)
    .where(eq(interviews.scenarioId, scenarioId))
    .orderBy(desc(interviews.createdAt));
  return rows.map(toInterview);
}

export async function listInterviewsByRunGroup(
  db: Database,
  runGroupId: string,
): Promise<InterviewRecord[]> {
  const rows = await db
    .select()
    .from(interviews)
    .where(eq(interviews.runGroupId, runGroupId))
    .orderBy(desc(interviews.createdAt));
  return rows.map(toInterview);
}

/** Appends chat turns under a row lock, so two quick messages cannot overwrite each other. */
export async function appendChatTurns(
  db: Database,
  id: string,
  turns: readonly ChatTurn[],
): Promise<InterviewRecord> {
  const checked = parseForWrite(ChatTurnSchema.array(), turns);
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ transcript: interviews.transcript })
      .from(interviews)
      .where(eq(interviews.id, id))
      .for("update");
    if (!current) throw new NotFoundError("Interview");
    const rows = await tx
      .update(interviews)
      .set({ transcript: [...current.transcript, ...checked] })
      .where(eq(interviews.id, id))
      .returning();
    return toInterview(firstOrThrow(rows, "Interview"));
  });
}

/** The next panel seed ordinal of a replica (DATA_MODEL section 4.20): 0 for its first panel. */
export async function nextPanelOrdinal(db: Database, runId: string): Promise<number> {
  const [row] = await db
    .select({ next: sql<number>`coalesce(max(${interviews.seedOrdinal}) + 1, 0)::int` })
    .from(interviews)
    .where(and(eq(interviews.runId, runId), eq(interviews.kind, "panel")));
  return row?.next ?? 0;
}

/**
 * Appends one user turn only while the chat has fewer than `maxUserTurns` user turns (the row is
 * locked, so concurrent messages cannot both pass the cap). Null when the cap is reached.
 */
export async function appendUserTurn(
  db: Database,
  id: string,
  turn: ChatTurn,
  maxUserTurns: number,
): Promise<InterviewRecord | null> {
  const checked = parseForWrite(ChatTurnSchema, turn);
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ transcript: interviews.transcript })
      .from(interviews)
      .where(eq(interviews.id, id))
      .for("update");
    if (!current) throw new NotFoundError("Interview");
    if (current.transcript.filter((t) => t.role === "user").length >= maxUserTurns) return null;
    const rows = await tx
      .update(interviews)
      .set({ transcript: [...current.transcript, checked] })
      .where(eq(interviews.id, id))
      .returning();
    return toInterview(firstOrThrow(rows, "Interview"));
  });
}

export async function updateInterview(
  db: Database,
  id: string,
  patch: InterviewPatch,
): Promise<InterviewRecord> {
  const checked = {
    ...patch,
    ...(patch.answers
      ? { answers: parseForWrite(PanelAnswerRecordSchema.array(), patch.answers) }
      : {}),
    ...(patch.results ? { results: parseForWrite(PanelResultsSchema, patch.results) } : {}),
    ...(patch.progress ? { progress: parseForWrite(JobProgressSchema, patch.progress) } : {}),
  };
  return toInterview(
    firstOrThrow(
      await db.update(interviews).set(checked).where(eq(interviews.id, id)).returning(),
      "Interview",
    ),
  );
}

export async function transitionInterview(
  db: Database,
  id: string,
  to: InterviewStatus,
  patch: { readonly error?: ErrorInfo | null } = {},
): Promise<InterviewRecord> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ status: interviews.status, scenarioId: interviews.scenarioId })
      .from(interviews)
      .where(eq(interviews.id, id))
      .for("update");
    if (!current) throw new NotFoundError("Interview");
    assertTransition("interview", INTERVIEW_TRANSITIONS, current.status, to);
    const rows = await tx
      .update(interviews)
      .set({ ...patch, status: to })
      .where(eq(interviews.id, id))
      .returning();
    if (current.status !== to) {
      await appendStatusChange(tx, {
        scenarioId: current.scenarioId,
        refType: "interview",
        refId: id,
        from: current.status,
        to,
      });
    }
    return toInterview(firstOrThrow(rows, "Interview"));
  });
}
