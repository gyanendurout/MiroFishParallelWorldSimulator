import { eq, inArray, sql, type SQL } from "drizzle-orm";

import type { ScenarioCounts, ScenarioListStats } from "@/lib/engine/schemas/dto";
import type { WorldStatus } from "@/lib/engine/schemas/enums";

import type { Database } from "../client";
import {
  interviews,
  llmCalls,
  reports,
  runGroups,
  runs,
  scenarios,
  seedDocuments,
  worlds,
} from "../schema";

import type { RunGroupRecord } from "./run-groups";

/**
 * Read-side aggregates of a scenario (API.md R2, R3, R5): each is one statement with correlated
 * subqueries, so a dashboard page or a hub costs a fixed number of queries whatever its size.
 */

const countWhere = (table: SQL | ReturnType<typeof sql.identifier>, where: SQL) =>
  sql<number>`(select count(*)::int from ${table} where ${where})`;

const ledgerSum = (scenarioId: SQL | string) =>
  sql<number>`(select coalesce(sum(${llmCalls.costUsd}), 0)::float8 from ${llmCalls} where ${llmCalls.scenarioId} = ${scenarioId})`;

export interface ScenarioSummary {
  readonly counts: ScenarioCounts;
  readonly costUsd: number;
}

/** Child counts and the ledger sum of one scenario (ScenarioDto); null when it does not exist. */
export async function scenarioSummary(
  db: Database,
  scenarioId: string,
): Promise<ScenarioSummary | null> {
  const own = (table: { scenarioId: unknown }) => sql`${table.scenarioId} = ${scenarioId}`;
  const [row] = await db
    .select({
      seeds: countWhere(sql`${seedDocuments}`, own(seedDocuments)),
      worlds: countWhere(sql`${worlds}`, own(worlds)),
      runGroups: countWhere(sql`${runGroups}`, own(runGroups)),
      reports: countWhere(sql`${reports}`, own(reports)),
      interviews: countWhere(sql`${interviews}`, own(interviews)),
      costUsd: ledgerSum(scenarioId),
    })
    .from(scenarios)
    .where(eq(scenarios.id, scenarioId));
  if (!row) return null;
  const { costUsd, ...counts } = row;
  return { counts, costUsd: Number(costUsd) };
}

/**
 * The outer row's id, table-qualified: drizzle renders a column of a single-table select unqualified,
 * which inside a correlated subquery would bind to the inner table's own `id`.
 */
const OUTER_SCENARIO_ID = sql.raw('"scenarios"."id"');

type LastGroupJson = {
  id: string;
  label: string;
  status: RunGroupRecord["status"];
  completedAt: string | null;
};

/** Dashboard figures for a page of scenarios (addendum G9), keyed by scenario id. */
export async function scenarioListStats(
  db: Database,
  scenarioIds: readonly string[],
): Promise<ReadonlyMap<string, ScenarioListStats>> {
  if (scenarioIds.length === 0) return new Map();
  const groupsOf = sql`${runGroups.scenarioId} = ${OUTER_SCENARIO_ID}`;
  const rows = await db
    .select({
      id: scenarios.id,
      costUsd: ledgerSum(OUTER_SCENARIO_ID),
      runGroupCount: countWhere(sql`${runGroups}`, groupsOf),
      lastRunAt: sql<
        string | null
      >`(select max(coalesce(${runGroups.completedAt}, ${runGroups.startedAt}, ${runGroups.createdAt})) from ${runGroups} where ${groupsOf})`,
      worldStatus: sql<WorldStatus | null>`(select ${worlds.status} from ${worlds} where ${worlds.scenarioId} = ${OUTER_SCENARIO_ID} order by ${worlds.createdAt} desc, ${worlds.id} desc limit 1)`,
      lastRunGroup: sql<LastGroupJson | null>`(select json_build_object('id', ${runGroups.id}, 'label', ${runGroups.label}, 'status', ${runGroups.status}, 'completedAt', ${runGroups.completedAt}) from ${runGroups} where ${groupsOf} order by ${runGroups.createdAt} desc, ${runGroups.id} desc limit 1)`,
    })
    .from(scenarios)
    .where(inArray(scenarios.id, [...scenarioIds]));
  return new Map(rows.map((row) => [row.id, toListStats(row)]));
}

function toListStats(row: {
  costUsd: number;
  runGroupCount: number;
  lastRunAt: string | Date | null;
  worldStatus: WorldStatus | null;
  lastRunGroup: LastGroupJson | null;
}): ScenarioListStats {
  const group = row.lastRunGroup;
  return {
    costUsd: Number(row.costUsd),
    runGroupCount: row.runGroupCount,
    lastRunAt: row.lastRunAt === null ? null : new Date(row.lastRunAt),
    worldStatus: row.worldStatus,
    lastRunGroup: group
      ? {
          id: group.id,
          label: group.label,
          status: group.status,
          completedAt: group.completedAt === null ? null : new Date(group.completedAt),
        }
      : null,
  };
}

/** Jobs that would write into the scenario (DATA_MODEL §11, plus extraction: PD-14). */
export async function activeJobCount(db: Database, scenarioId: string): Promise<number> {
  const [row] = await db
    .select({
      n: sql<number>`(
        ${countWhere(sql`${runs}`, sql`${runs.scenarioId} = ${scenarioId} and ${runs.status} in ('queued', 'running')`)}
      + ${countWhere(sql`${worlds}`, sql`${worlds.scenarioId} = ${scenarioId} and ${worlds.status} = 'building'`)}
      + ${countWhere(sql`${reports}`, sql`${reports.scenarioId} = ${scenarioId} and ${reports.status} = 'generating'`)}
      + ${countWhere(sql`${interviews}`, sql`${interviews.scenarioId} = ${scenarioId} and ${interviews.status} = 'running'`)})`,
    })
    .from(scenarios)
    .where(eq(scenarios.id, scenarioId));
  return Number(row?.n ?? 0);
}

const DIRECT_TABLES = [
  "seed_documents",
  "entities",
  "relations",
  "facts",
  "worlds",
  "run_groups",
  "runs",
  "reports",
  "interviews",
  "llm_calls",
  "job_events",
  "kg_chunk_extractions",
] as const;
const WORLD_TABLES = ["agents", "communities", "agent_follows", "posts"] as const;
const RUN_TABLES = ["reactions", "exposures", "agent_states", "run_rounds", "narratives"] as const;

/** Pre-delete row counts per table (API.md R5). Table names are code constants, never input. */
export async function scenarioRowCounts(
  db: Database,
  scenarioId: string,
): Promise<Readonly<Record<string, number>>> {
  const count = (table: string, where: SQL) =>
    [table, countWhere(sql.identifier(table), where)] as const;
  const inWorlds = sql`world_id in (select id from worlds where scenario_id = ${scenarioId})`;
  const inRuns = sql`run_id in (select id from runs where scenario_id = ${scenarioId})`;
  const columns = Object.fromEntries([
    ...DIRECT_TABLES.map((table) => count(table, sql`scenario_id = ${scenarioId}`)),
    ...WORLD_TABLES.map((table) => count(table, inWorlds)),
    ...RUN_TABLES.map((table) => count(table, inRuns)),
    count(
      "run_events",
      sql`run_group_id in (select id from run_groups where scenario_id = ${scenarioId})`,
    ),
  ]);
  const [row] = await db.select(columns).from(scenarios).where(eq(scenarios.id, scenarioId));
  return Object.fromEntries(Object.entries(row ?? {}).map(([key, n]) => [key, Number(n)]));
}
