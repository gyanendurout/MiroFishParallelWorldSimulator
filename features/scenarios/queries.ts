import "server-only";

import { z } from "zod";

import {
  getRepositories,
  requireRow,
  type Repositories,
  type ScenarioRecord,
} from "@/lib/db/repositories";
import {
  toInterviewSummaryDto,
  toReportSummaryDto,
  toRunGroupSummaryDto,
  toScenarioDto,
  toScenarioSummaryDto,
  toSeedDto,
  toWorldSummaryDto,
  type InterviewSummaryDto,
  type ReportSummaryDto,
  type RunGroupSummaryDto,
  type ScenarioDto,
  type ScenarioListStats,
  type ScenarioSummaryDto,
  type SeedDto,
  type WorldSummaryDto,
} from "@/lib/engine/schemas/dto";
import { toIso } from "@/lib/utils/iso";
import { decodeCursor, toPage, type Page } from "@/lib/utils/pagination";

import type { ListScenariosQuery } from "./schemas";

const SCENARIO_CURSOR = z.tuple([z.iso.datetime(), z.uuid()]);
const NO_STATS: ScenarioListStats = {
  costUsd: 0,
  runGroupCount: 0,
  lastRunAt: null,
  worldStatus: null,
  lastRunGroup: null,
};

export async function scenarioDto(repos: Repositories, row: ScenarioRecord): Promise<ScenarioDto> {
  const summary = await requireRow(repos.scenarios.summaryOf(row.id), "Scenario");
  return toScenarioDto(row, summary);
}

/** R2 — dashboard list: one page query plus one stats query (addendum G9). */
export async function listScenarios(query: ListScenariosQuery): Promise<Page<ScenarioSummaryDto>> {
  const repos = await getRepositories();
  const key = query.cursor ? decodeCursor(query.cursor, SCENARIO_CURSOR) : undefined;
  const rows = await repos.scenarios.list({
    limit: query.limit + 1,
    after: key ? { updatedAt: new Date(key[0]), id: key[1] } : undefined,
    status: query.status,
    template: query.template,
  });
  const stats = await repos.scenarios.listStats(rows.slice(0, query.limit).map((row) => row.id));
  return toPage(
    rows,
    query.limit,
    (row) => [toIso(row.updatedAt), row.id],
    (row) => toScenarioSummaryDto(row, stats.get(row.id) ?? NO_STATS),
  );
}

export type ScenarioHubDto = {
  readonly scenario: ScenarioDto;
  readonly seeds: readonly SeedDto[];
  readonly worlds: readonly WorldSummaryDto[];
  readonly runGroups: readonly RunGroupSummaryDto[];
  readonly reports: readonly ReportSummaryDto[];
  readonly interviews: readonly InterviewSummaryDto[];
};

/** R3 — also the page loader of /scenarios/[id] (T4.3). */
export async function getScenarioHub(id: string): Promise<ScenarioHubDto> {
  const repos = await getRepositories();
  const row = await requireRow(repos.scenarios.findById(id), "Scenario");
  const [scenario, seeds, worlds, runGroups, reports, interviews] = await Promise.all([
    scenarioDto(repos, row),
    repos.seeds.listByScenario(id),
    repos.worlds.listByScenario(id),
    repos.runGroups.listByScenario(id),
    repos.reports.listByScenario(id),
    repos.interviews.listByScenario(id),
  ]);
  return {
    scenario,
    seeds: seeds.map(toSeedDto),
    worlds: worlds.map(toWorldSummaryDto),
    runGroups: runGroups.map(toRunGroupSummaryDto),
    reports: reports.map(toReportSummaryDto),
    interviews: interviews.map(toInterviewSummaryDto),
  };
}
