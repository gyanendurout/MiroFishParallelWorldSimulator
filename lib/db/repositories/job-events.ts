import { and, asc, count, eq, gt, inArray, or, sql } from "drizzle-orm";

import type { JobLevel, JobRefType } from "@/lib/engine/schemas/enums";
import { InternalError } from "@/lib/utils/errors";

import type { Database } from "../client";
import { jobEvents } from "../schema";

export type JobEventRecord = typeof jobEvents.$inferSelect;
export interface NewJobEventRecord {
  readonly scenarioId: string;
  readonly refType: JobRefType;
  readonly refId: string;
  readonly runId?: string | null;
  readonly stepId?: string | null;
  readonly level: JobLevel;
  readonly code: string;
  readonly message: string;
  readonly data?: Record<string, unknown>;
}

/** `data` is a small payload (API.md section 5.2); anything over 4 KB is replaced by a marker. */
export const JOB_EVENT_DATA_MAX_BYTES = 4_096;

function boundedData(data: Record<string, unknown> = {}): Record<string, unknown> {
  const size = new TextEncoder().encode(JSON.stringify(data)).length;
  return size <= JOB_EVENT_DATA_MAX_BYTES ? data : { truncated: true, bytes: size };
}

export async function appendJobEvent(
  db: Database,
  event: NewJobEventRecord,
): Promise<JobEventRecord> {
  const [row] = await db
    .insert(jobEvents)
    .values({ ...event, data: boundedData(event.data) })
    .returning();
  if (!row) throw new InternalError("The job event could not be recorded.");
  return row;
}

export interface StatusChange {
  readonly scenarioId: string;
  readonly refType: JobRefType;
  readonly refId: string;
  readonly runId?: string | null;
  /** null when the aggregate was just created. */
  readonly from: string | null;
  readonly to: string;
  readonly reason?: string;
}

/** The `<aggregate>.status` event with `{ from, to, reason? }` (API.md section 5.2, DATA_MODEL.md 8). */
export async function appendStatusChange(db: Database, change: StatusChange): Promise<void> {
  const aggregate = change.refType;
  await appendJobEvent(db, {
    scenarioId: change.scenarioId,
    refType: change.refType,
    refId: change.refId,
    runId: change.runId ?? null,
    level: "info",
    code: `${aggregate}.status`,
    message: `${aggregate.replace("_", " ")} ${change.from ?? "new"} -> ${change.to}`,
    data: { from: change.from, to: change.to, ...(change.reason ? { reason: change.reason } : {}) },
  });
}

/** Earlier `<aggregate>.status` transitions to `to`: the attempt part of deterministic event ids (API.md §6.1; PD-16). */
export async function countStatusChanges(
  db: Database,
  filter: {
    readonly refType: JobRefType;
    readonly refId: string;
    readonly to?: string;
    readonly reason?: string;
  },
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(jobEvents)
    .where(
      and(
        eq(jobEvents.refType, filter.refType),
        eq(jobEvents.refId, filter.refId),
        eq(jobEvents.code, `${filter.refType}.status`),
        filter.to === undefined ? undefined : sql`${jobEvents.data} ->> 'to' = ${filter.to}`,
        filter.reason === undefined
          ? undefined
          : sql`${jobEvents.data} ->> 'reason' = ${filter.reason}`,
      ),
    );
  return row?.n ?? 0;
}

export async function listJobEvents(
  db: Database,
  query: { refType: JobRefType; refId: string; afterSeq?: number; limit: number },
): Promise<JobEventRecord[]> {
  return db
    .select()
    .from(jobEvents)
    .where(
      and(
        eq(jobEvents.refType, query.refType),
        eq(jobEvents.refId, query.refId),
        gt(jobEvents.seq, query.afterSeq ?? 0),
      ),
    )
    .orderBy(asc(jobEvents.seq))
    .limit(query.limit);
}

export async function listJobEventsByRun(
  db: Database,
  runId: string,
  page: { readonly afterSeq?: number; readonly limit: number },
): Promise<JobEventRecord[]> {
  return db
    .select()
    .from(jobEvents)
    .where(and(eq(jobEvents.runId, runId), gt(jobEvents.seq, page.afterSeq ?? 0)))
    .orderBy(asc(jobEvents.seq))
    .limit(page.limit);
}

/** Newest event seq of a run group: its own events plus those of its replicas (0 when none); feeds the R16 ETag. */
export async function latestGroupJobSeq(
  db: Database,
  runGroupId: string,
  runIds: readonly string[],
): Promise<number> {
  const [row] = await db
    .select({ seq: sql<number>`coalesce(max(${jobEvents.seq}), 0)`.mapWith(Number) })
    .from(jobEvents)
    .where(
      or(
        and(eq(jobEvents.refType, "run_group"), eq(jobEvents.refId, runGroupId)),
        runIds.length > 0 ? inArray(jobEvents.runId, [...runIds]) : undefined,
      ),
    );
  return row?.seq ?? 0;
}
