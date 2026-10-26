import { and, asc, count, eq, inArray, isNotNull, isNull, notInArray, or, sql } from "drizzle-orm";

import type { ErrorInfo } from "@/lib/engine/schemas/common";
import type { PartialReason, RunStatus } from "@/lib/engine/schemas/enums";
import { RunProgressSchema, type RunProgress } from "@/lib/engine/schemas/progress";
import { RunConfigSchema } from "@/lib/engine/schemas/run";
import { NotFoundError } from "@/lib/utils/errors";

import type { Database } from "../client";
import { appMeta, runs } from "../schema";
import { RUN_TRANSITIONS, TERMINAL_RUN_STATUSES, assertTransition } from "../transitions";
import { assertCount, assertSpend, firstOrThrow, parseForWrite } from "./helpers";
import { appendStatusChange } from "./job-events";

export type RunRecord = typeof runs.$inferSelect;
export type NewRunRecord = Omit<typeof runs.$inferInsert, "id" | "createdAt" | "updatedAt">;
export interface RunTransitionPatch {
  readonly partialReason?: PartialReason | null;
  readonly error?: ErrorInfo | null;
  readonly startedAt?: Date;
  readonly completedAt?: Date;
  readonly currentRound?: number;
  readonly digest?: string;
  readonly cancelRequested?: boolean;
  readonly dispatchedAt?: Date | null;
}
/** Raw update: no state-machine check and no status event (use transitionRun for those). */
export type RunPatch = RunTransitionPatch & { readonly status?: RunStatus };
export interface DispatchClaim {
  readonly id: string;
  readonly runGroupId: string;
  readonly dispatchCount: number;
}

export async function insertRuns(
  db: Database,
  rows: readonly NewRunRecord[],
): Promise<RunRecord[]> {
  if (rows.length === 0) return [];
  const checked = rows.map((row) => ({
    ...row,
    config: parseForWrite(RunConfigSchema, row.config),
    progress: parseForWrite(RunProgressSchema, row.progress),
  }));
  return db.insert(runs).values(checked).returning();
}

export async function updateRun(db: Database, id: string, patch: RunPatch): Promise<RunRecord> {
  return firstOrThrow(await db.update(runs).set(patch).where(eq(runs.id, id)).returning(), "Run");
}

export async function getRun(db: Database, id: string): Promise<RunRecord | null> {
  const [row] = await db.select().from(runs).where(eq(runs.id, id));
  return row ?? null;
}

/** The run row locked for the rest of the transaction (lock order: runs, then run_groups). */
export async function lockRun(db: Database, id: string): Promise<RunRecord | null> {
  const [row] = await db.select().from(runs).where(eq(runs.id, id)).for("update");
  return row ?? null;
}

export interface RunHeader {
  readonly id: string;
  readonly status: RunStatus;
  readonly cancelRequested: boolean;
}

/** Id, status and the cancel flag only: the step guard never reads config, progress or vars. */
export async function getRunHeader(db: Database, id: string): Promise<RunHeader | null> {
  const [row] = await db
    .select({ id: runs.id, status: runs.status, cancelRequested: runs.cancelRequested })
    .from(runs)
    .where(eq(runs.id, id));
  return row ?? null;
}

export async function listRuns(db: Database, runGroupId: string): Promise<RunRecord[]> {
  return db
    .select()
    .from(runs)
    .where(eq(runs.runGroupId, runGroupId))
    .orderBy(asc(runs.replicaIndex));
}

/** Locks the replica, checks DATA_MODEL.md section 8.3 and writes a `run.status` event. */
export async function transitionRun(
  db: Database,
  id: string,
  to: RunStatus,
  patch: RunTransitionPatch = {},
): Promise<RunRecord> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ status: runs.status, scenarioId: runs.scenarioId })
      .from(runs)
      .where(eq(runs.id, id))
      .for("update");
    if (!current) throw new NotFoundError("Run");
    assertTransition("run", RUN_TRANSITIONS, current.status, to);
    const rows = await tx
      .update(runs)
      .set({ ...patch, status: to })
      .where(eq(runs.id, id))
      .returning();
    if (current.status !== to) {
      const reason = patch.partialReason ?? undefined;
      await appendStatusChange(tx, {
        scenarioId: current.scenarioId,
        refType: "run",
        refId: id,
        runId: id,
        from: current.status,
        to,
        reason,
      });
    }
    return firstOrThrow(rows, "Run");
  });
}

/** Merges a progress patch and bumps `version`; a no-op (null) once the replica is terminal. */
export async function mergeRunProgress(
  db: Database,
  id: string,
  patch: Partial<RunProgress>,
  now: Date,
): Promise<RunProgress | null> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ status: runs.status, progress: runs.progress })
      .from(runs)
      .where(eq(runs.id, id))
      .for("update");
    if (!current) throw new NotFoundError("Run");
    if (TERMINAL_RUN_STATUSES.includes(current.status)) return null;
    const progress = parseForWrite(RunProgressSchema, {
      ...current.progress,
      ...patch,
      version: current.progress.version + 1,
      updatedAt: now.toISOString(),
    });
    await tx.update(runs).set({ progress }).where(eq(runs.id, id));
    return progress;
  });
}

/** Sets cancel_requested on every unfinished replica of the group and returns them. */
export async function requestCancel(db: Database, runGroupId: string): Promise<RunRecord[]> {
  return db
    .update(runs)
    .set({ cancelRequested: true })
    .where(
      and(eq(runs.runGroupId, runGroupId), notInArray(runs.status, [...TERMINAL_RUN_STATUSES])),
    )
    .returning();
}

export async function isCancelRequested(db: Database, runId: string): Promise<boolean> {
  const [row] = await db
    .select({ flag: runs.cancelRequested })
    .from(runs)
    .where(eq(runs.id, runId));
  if (!row) throw new NotFoundError("Run");
  return row.flag;
}

/** Adds a step's spend in the same transaction as its writes (ENGINE.md section 16.1). */
export async function addRunCost(
  db: Database,
  runId: string,
  delta: { readonly costUsd: number; readonly llmCalls: number },
): Promise<void> {
  assertSpend(delta.costUsd, "run cost");
  assertCount(delta.llmCalls, "call count");
  await db
    .update(runs)
    .set({
      costUsd: sql`${runs.costUsd} + ${delta.costUsd}`,
      llmCallCount: sql`${runs.llmCallCount} + ${delta.llmCalls}`,
    })
    .where(eq(runs.id, runId));
}

/** Queued plus running replicas, globally (MAX_QUEUED_RUNS, API.md section 1.6). */
export async function countActiveRuns(db: Database): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(runs)
    .where(inArray(runs.status, ["queued", "running"]));
  return row?.n ?? 0;
}

const DISPATCH_LOCK_KEY = "dispatch-lock";

/**
 * API.md section 6.4 step 1-2: hands free slots (maxConcurrentRuns minus running or dispatched
 * replicas) to queued replicas in FIFO order (created_at, replica index, then id, so replicas created
 * in one transaction are ordered deterministically). A row lock on app_meta("dispatch-lock")
 * serialises concurrent dispatchers (the transaction pooler allows row locks, not advisory locks).
 */
export async function claimDispatchSlots(
  db: Database,
  maxConcurrentRuns: number,
): Promise<DispatchClaim[]> {
  return db.transaction(async (tx) => {
    await tx.insert(appMeta).values({ key: DISPATCH_LOCK_KEY, value: {} }).onConflictDoNothing();
    await tx
      .select({ key: appMeta.key })
      .from(appMeta)
      .where(eq(appMeta.key, DISPATCH_LOCK_KEY))
      .for("update");
    const [active] = await tx
      .select({ n: count() })
      .from(runs)
      .where(
        or(
          eq(runs.status, "running"),
          and(eq(runs.status, "queued"), isNotNull(runs.dispatchedAt)),
        ),
      );
    const slots = maxConcurrentRuns - (active?.n ?? 0);
    if (slots <= 0) return [];
    const waiting = await tx
      .select({ id: runs.id })
      .from(runs)
      .where(
        and(eq(runs.status, "queued"), isNull(runs.dispatchedAt), eq(runs.cancelRequested, false)),
      )
      .orderBy(asc(runs.createdAt), asc(runs.replicaIndex), asc(runs.id))
      .limit(slots)
      .for("update", { skipLocked: true });
    if (waiting.length === 0) return [];
    return tx
      .update(runs)
      .set({ dispatchedAt: sql`now()`, dispatchCount: sql`${runs.dispatchCount} + 1` })
      .where(
        inArray(
          runs.id,
          waiting.map((w) => w.id),
        ),
      )
      .returning({ id: runs.id, runGroupId: runs.runGroupId, dispatchCount: runs.dispatchCount });
  });
}

/** Dispatched replicas that have not started yet: re-announced on every dispatch (dedupe by event id). */
export async function listDispatchedQueuedRuns(db: Database): Promise<DispatchClaim[]> {
  return db
    .select({ id: runs.id, runGroupId: runs.runGroupId, dispatchCount: runs.dispatchCount })
    .from(runs)
    .where(
      and(eq(runs.status, "queued"), isNotNull(runs.dispatchedAt), eq(runs.cancelRequested, false)),
    )
    .orderBy(asc(runs.createdAt), asc(runs.replicaIndex));
}
