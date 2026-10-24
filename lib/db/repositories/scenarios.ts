import { and, desc, eq, lt, or, type SQL } from "drizzle-orm";

import {
  ErrorInfoSchema,
  JobProgressSchema,
  type ErrorInfo,
  type JobProgress,
} from "@/lib/engine/schemas/common";
import type { ScenarioStatus, ScenarioTemplate } from "@/lib/engine/schemas/enums";
import { KnowledgeStatsSchema, type KnowledgeStats } from "@/lib/engine/schemas/knowledge";
import { ScenarioSettingsSchema, type ScenarioSettings } from "@/lib/engine/schemas/scenario";
import { NotFoundError } from "@/lib/utils/errors";

import type { Database } from "../client";
import { scenarios } from "../schema";
import { SCENARIO_TRANSITIONS, assertTransition } from "../transitions";
import { firstOrThrow, parseForWrite, parseJson, parseOptional } from "./helpers";
import { appendStatusChange } from "./job-events";

type Row = typeof scenarios.$inferSelect;
export type ScenarioRecord = Omit<Row, "settings" | "knowledgeStats" | "progress" | "error"> & {
  readonly settings: ScenarioSettings;
  readonly knowledgeStats: KnowledgeStats | null;
  readonly progress: JobProgress | null;
  readonly error: ErrorInfo | null;
};
export interface NewScenarioRecord {
  readonly title: string;
  readonly question: string;
  readonly template: ScenarioTemplate;
  readonly seed: number;
  readonly description?: string | null;
  readonly subjectHint?: string | null;
  /** Parsed with ScenarioSettingsSchema (defaults applied). */
  readonly settings?: unknown;
  readonly exampleKey?: string | null;
  readonly requestId?: string | null;
}
/** Raw update: no state-machine check and no status event (use transitionScenario for those). */
export type ScenarioPatch = Partial<Omit<NewScenarioRecord, "exampleKey" | "requestId">> & {
  readonly status?: ScenarioStatus;
  readonly error?: ErrorInfo | null;
  readonly knowledgeStale?: boolean;
  readonly knowledgeStats?: KnowledgeStats | null;
  readonly progress?: JobProgress | null;
};
export interface ScenarioTransitionPatch {
  readonly error?: ErrorInfo | null;
  readonly progress?: JobProgress | null;
  readonly knowledgeStats?: KnowledgeStats | null;
  readonly knowledgeStale?: boolean;
}

function toScenario(row: Row): ScenarioRecord {
  return {
    ...row,
    settings: parseJson(ScenarioSettingsSchema, row.settings, "scenarios.settings"),
    knowledgeStats: parseOptional(
      KnowledgeStatsSchema,
      row.knowledgeStats,
      "scenarios.knowledge_stats",
    ),
    progress: parseOptional(JobProgressSchema, row.progress, "scenarios.progress"),
    error: parseOptional(ErrorInfoSchema, row.error, "scenarios.error"),
  };
}

export async function createScenario(
  db: Database,
  input: NewScenarioRecord,
): Promise<ScenarioRecord> {
  const settings = parseForWrite(ScenarioSettingsSchema, input.settings ?? {});
  const rows = await db
    .insert(scenarios)
    .values({ ...input, settings })
    .returning();
  return toScenario(firstOrThrow(rows, "Scenario"));
}

export async function getScenario(db: Database, id: string): Promise<ScenarioRecord | null> {
  const [row] = await db.select().from(scenarios).where(eq(scenarios.id, id));
  return row ? toScenario(row) : null;
}

export async function findScenarioByRequestId(
  db: Database,
  requestId: string,
): Promise<ScenarioRecord | null> {
  const [row] = await db.select().from(scenarios).where(eq(scenarios.requestId, requestId));
  return row ? toScenario(row) : null;
}

export async function findScenarioByExampleKey(
  db: Database,
  exampleKey: string,
): Promise<ScenarioRecord | null> {
  const [row] = await db.select().from(scenarios).where(eq(scenarios.exampleKey, exampleKey));
  return row ? toScenario(row) : null;
}

export interface ListScenariosQuery {
  readonly limit: number;
  /** Keyset cursor (API.md section 1.3): rows strictly after this (updatedAt, id) pair. */
  readonly after?: { readonly updatedAt: Date; readonly id: string };
  readonly status?: ScenarioStatus;
  readonly template?: ScenarioTemplate;
}

/** Dashboard order: updated_at desc, id desc (scenarios_updated_idx). */
export async function listScenarios(
  db: Database,
  query: ListScenariosQuery,
): Promise<ScenarioRecord[]> {
  const { after } = query;
  const conditions = [
    query.status ? eq(scenarios.status, query.status) : undefined,
    query.template ? eq(scenarios.template, query.template) : undefined,
    after
      ? or(
          lt(scenarios.updatedAt, after.updatedAt),
          and(eq(scenarios.updatedAt, after.updatedAt), lt(scenarios.id, after.id)),
        )
      : undefined,
  ].filter((condition): condition is SQL => condition !== undefined);
  const rows = await db
    .select()
    .from(scenarios)
    .where(and(...conditions))
    .orderBy(desc(scenarios.updatedAt), desc(scenarios.id))
    .limit(query.limit);
  return rows.map(toScenario);
}

export async function updateScenario(
  db: Database,
  id: string,
  patch: ScenarioPatch,
): Promise<ScenarioRecord> {
  const { settings, ...rest } = patch;
  const parsed =
    settings === undefined ? {} : { settings: parseForWrite(ScenarioSettingsSchema, settings) };
  const rows = await db
    .update(scenarios)
    .set({ ...rest, ...parsed })
    .where(eq(scenarios.id, id))
    .returning();
  return toScenario(firstOrThrow(rows, "Scenario"));
}

/** SELECT … FOR UPDATE inside the caller's transaction: serialises commands on one scenario. */
export async function lockScenario(db: Database, id: string): Promise<ScenarioRecord | null> {
  const [row] = await db.select().from(scenarios).where(eq(scenarios.id, id)).for("update");
  return row ? toScenario(row) : null;
}

/** Locks the row, checks the state machine, writes the new status and a `scenario.status` event. */
export async function transitionScenario(
  db: Database,
  id: string,
  to: ScenarioStatus,
  patch: ScenarioTransitionPatch = {},
): Promise<ScenarioRecord> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ status: scenarios.status })
      .from(scenarios)
      .where(eq(scenarios.id, id))
      .for("update");
    if (!current) throw new NotFoundError("Scenario");
    assertTransition("scenario", SCENARIO_TRANSITIONS, current.status, to);
    const rows = await tx
      .update(scenarios)
      .set({ ...patch, status: to })
      .where(eq(scenarios.id, id))
      .returning();
    if (current.status !== to) {
      await appendStatusChange(tx, {
        scenarioId: id,
        refType: "scenario",
        refId: id,
        from: current.status,
        to,
      });
    }
    return toScenario(firstOrThrow(rows, "Scenario"));
  });
}

/** Cascades to every row the scenario owns (DATA_MODEL.md section 11). */
export async function deleteScenario(db: Database, id: string): Promise<boolean> {
  const rows = await db
    .delete(scenarios)
    .where(eq(scenarios.id, id))
    .returning({ id: scenarios.id });
  return rows.length > 0;
}
