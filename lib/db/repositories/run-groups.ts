import { asc, count, desc, eq } from "drizzle-orm";

import { CostEstimateSchema } from "@/lib/engine/schemas/cost";
import { GroupAggregateSchema, type GroupAggregate } from "@/lib/engine/schemas/metrics";
import { initialRunProgress } from "@/lib/engine/schemas/progress";
import { RunConfigSchema, VariantSchema } from "@/lib/engine/schemas/run";
import type { ErrorInfo } from "@/lib/engine/schemas/common";
import { NotFoundError } from "@/lib/utils/errors";

import type { Database } from "../client";
import { runEvents, runGroups, runs } from "../schema";
import { deriveGroupStatus, type RunOutcome } from "../transitions";
import { firstOrThrow, parseForWrite, parseOptional } from "./helpers";
import { appendStatusChange } from "./job-events";
import { insertRuns, type RunRecord } from "./runs";

export type RunGroupRow = typeof runGroups.$inferSelect;
export type RunGroupRecord = Omit<RunGroupRow, "aggregate"> & {
  readonly aggregate: GroupAggregate | null;
};
export type RunEventRecord = typeof runEvents.$inferSelect;
export type NewRunGroupRecord = Omit<
  typeof runGroups.$inferInsert,
  | "id"
  | "status"
  | "partialReason"
  | "aggregate"
  | "costUsd"
  | "createdAt"
  | "updatedAt"
  | "startedAt"
  | "completedAt"
>;
export type NewRunEventRecord = Omit<typeof runEvents.$inferInsert, "id" | "createdAt">;
/** A run-group event before it has a group (createRunGroup). */
export type GroupEventInput = Omit<NewRunEventRecord, "runGroupId">;

const toGroup = (row: RunGroupRow): RunGroupRecord => ({
  ...row,
  aggregate: parseOptional(GroupAggregateSchema, row.aggregate, "run_groups.aggregate"),
});

const checkedGroup = (group: NewRunGroupRecord): NewRunGroupRecord => ({
  ...group,
  config: parseForWrite(RunConfigSchema, group.config),
  variant: parseForWrite(VariantSchema, group.variant),
  estimate: parseForWrite(CostEstimateSchema, group.estimate),
});

/** Plain insert of the group row; commands add replicas and events in the same transaction. */
export async function insertRunGroup(
  db: Database,
  row: NewRunGroupRecord,
): Promise<RunGroupRecord> {
  const rows = await db.insert(runGroups).values(checkedGroup(row)).returning();
  return toGroup(firstOrThrow(rows, "Run group"));
}

export async function insertRunEvents(
  db: Database,
  rows: readonly NewRunEventRecord[],
): Promise<RunEventRecord[]> {
  return rows.length === 0
    ? []
    : db
        .insert(runEvents)
        .values([...rows])
        .returning();
}

/**
 * createRunGroup (DATA_MODEL.md section 8.3): the group, R queued replicas (seed = base + i, the
 * group config with its per-replica cap) and the shared events, in one transaction.
 */
export async function createRunGroup(
  db: Database,
  input: {
    readonly group: NewRunGroupRecord;
    readonly events: readonly GroupEventInput[];
    readonly totalRounds: number;
    readonly now: Date;
  },
): Promise<{ group: RunGroupRecord; runs: RunRecord[]; events: RunEventRecord[] }> {
  return db.transaction(async (tx) => {
    const group = await insertRunGroup(tx, input.group);
    const replicas = Array.from({ length: group.replicas }, (_, i) => ({
      runGroupId: group.id,
      worldId: group.worldId,
      scenarioId: group.scenarioId,
      replicaIndex: i,
      seed: group.baseSeed + i,
      config: group.config,
      totalRounds: input.totalRounds,
      progress: initialRunProgress(input.now, input.totalRounds),
    }));
    const insertedRuns = await insertRuns(tx, replicas);
    const events = await insertRunEvents(
      tx,
      input.events.map((e) => ({ ...e, runGroupId: group.id })),
    );
    return { group, runs: insertedRuns, events };
  });
}

export async function getRunGroup(db: Database, id: string): Promise<RunGroupRecord | null> {
  const [row] = await db.select().from(runGroups).where(eq(runGroups.id, id));
  return row ? toGroup(row) : null;
}

export async function countRunGroupsByWorld(db: Database, worldId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(runGroups)
    .where(eq(runGroups.worldId, worldId));
  return row?.n ?? 0;
}

export async function findRunGroupByRequestId(
  db: Database,
  requestId: string,
): Promise<RunGroupRecord | null> {
  const [row] = await db.select().from(runGroups).where(eq(runGroups.requestId, requestId));
  return row ? toGroup(row) : null;
}

export async function listRunGroups(db: Database, scenarioId: string): Promise<RunGroupRecord[]> {
  const rows = await db
    .select()
    .from(runGroups)
    .where(eq(runGroups.scenarioId, scenarioId))
    .orderBy(desc(runGroups.createdAt));
  return rows.map(toGroup);
}

/** Events in ordinal order (ties at the same minute apply in ordinal order, DATA_MODEL.md 4.12). */
export async function listRunEvents(db: Database, runGroupId: string): Promise<RunEventRecord[]> {
  return db
    .select()
    .from(runEvents)
    .where(eq(runEvents.runGroupId, runGroupId))
    .orderBy(asc(runEvents.ordinal));
}

/** Raw update: no status derivation and no status event (use recomputeGroupStatus for those). */
export async function updateRunGroup(
  db: Database,
  id: string,
  patch: {
    readonly status?: RunGroupRecord["status"];
    readonly partialReason?: RunGroupRecord["partialReason"];
    readonly aggregate?: GroupAggregate | null;
    readonly error?: ErrorInfo | null;
    readonly startedAt?: Date;
    readonly completedAt?: Date | null;
  },
): Promise<RunGroupRecord> {
  const aggregate = patch.aggregate
    ? { aggregate: parseForWrite(GroupAggregateSchema, patch.aggregate) }
    : {};
  const rows = await db
    .update(runGroups)
    .set({ ...patch, ...aggregate })
    .where(eq(runGroups.id, id))
    .returning();
  return toGroup(firstOrThrow(rows, "Run group"));
}

/**
 * recomputeGroupStatus's storage half (DATA_MODEL.md section 8.3), in a transaction of its own: locks
 * the group row, derives the status from its replicas and writes it (plus a `run_group.status`
 * event) only when it changed. Concurrent calls serialise on the row lock, so it is safe on a bare
 * handle or inside the caller's transaction (then a savepoint); `changed` tells the caller whether
 * the group just reached its status, so the auto-report is emitted exactly once.
 */
export async function recomputeGroupStatus(
  db: Database,
  groupId: string,
): Promise<{ group: RunGroupRecord; previous: RunOutcome; changed: boolean }> {
  // Lock, read, write and event are one unit: inside the caller's transaction this is a savepoint and the
  // lock lasts to the outer commit; on a bare handle it is a transaction of its own.
  return db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(runGroups)
      .where(eq(runGroups.id, groupId))
      .for("update");
    if (!locked) throw new NotFoundError("Run group");
    const replicas = await tx
      .select({ status: runs.status, partialReason: runs.partialReason })
      .from(runs)
      .where(eq(runs.runGroupId, groupId));
    const next = deriveGroupStatus(replicas);
    const previous: RunOutcome = { status: locked.status, partialReason: locked.partialReason };
    const changed =
      next.status !== previous.status || next.partialReason !== previous.partialReason;
    if (!changed) return { group: toGroup(locked), previous, changed };
    const rows = await tx.update(runGroups).set(next).where(eq(runGroups.id, groupId)).returning();
    await appendStatusChange(tx, {
      scenarioId: locked.scenarioId,
      refType: "run_group",
      refId: groupId,
      from: previous.status,
      to: next.status,
    });
    return { group: toGroup(firstOrThrow(rows, "Run group")), previous, changed };
  });
}
