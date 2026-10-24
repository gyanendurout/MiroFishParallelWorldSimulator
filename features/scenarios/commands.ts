import "server-only";

import { randomInt } from "node:crypto";

import {
  createOnce,
  getRepositories,
  requireRow,
  type ScenarioRecord,
} from "@/lib/db/repositories";
import { ScenarioSettingsSchema } from "@/lib/engine/schemas";
import { toScenarioDto, type ScenarioDto } from "@/lib/engine/schemas/dto";
import { scenarioTemplateDefaults } from "@/lib/templates";
import { parseWith } from "@/lib/utils/api";
import { InvalidStateError } from "@/lib/utils/errors";
import { mergeDefined, withoutUndefined } from "@/lib/utils/objects";

import { scenarioDto } from "./queries";
import { SCENARIO_SEED_LIMIT, type CreateScenarioInput, type UpdateScenarioInput } from "./schemas";

const TITLE_MAX = 80;
const NO_CHILDREN = { seeds: 0, worlds: 0, runGroups: 0, reports: 0, interviews: 0 } as const;

export type CreateScenarioResult = { readonly scenario: ScenarioDto; readonly replayed?: true };
export type UpdateScenarioResult = { readonly scenario: ScenarioDto };
export type DeleteScenarioResult = {
  readonly deleted: { readonly id: string; readonly rows: Readonly<Record<string, number>> };
};

/** The question cut to 80 characters at a word boundary with an ellipsis (API.md R1; PD-13). */
export function defaultTitle(question: string): string {
  if (question.length <= TITLE_MAX) return question;
  const cut = question.slice(0, TITLE_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > TITLE_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

async function insertScenario(input: CreateScenarioInput): Promise<ScenarioRecord> {
  const merged = mergeDefined(scenarioTemplateDefaults(input.template), input.settings);
  const settings = parseWith(ScenarioSettingsSchema, merged);
  return (await getRepositories()).transaction(async (tx) => {
    const row = await tx.scenarios.insert({
      title: input.title ?? defaultTitle(input.question),
      question: input.question,
      description: input.description ?? null,
      template: input.template,
      subjectHint: input.subjectHint ?? null,
      seed: input.seed ?? randomInt(0, SCENARIO_SEED_LIMIT),
      settings,
      requestId: input.requestId ?? null,
    });
    await tx.jobEvents.append({
      scenarioId: row.id,
      refType: "scenario",
      refId: row.id,
      level: "info",
      code: "scenario.created",
      message: "Scenario created",
      data: { template: row.template },
    });
    return row;
  });
}

/** R1 — createScenario (API.md §7.2). */
export async function createScenario(input: CreateScenarioInput): Promise<CreateScenarioResult> {
  const repos = await getRepositories();
  const { row, replayed } = await createOnce(
    input.requestId,
    (id) => repos.scenarios.findByRequestId(id),
    () => insertScenario(input),
  );
  if (replayed) return { scenario: await scenarioDto(repos, row), replayed: true };
  return { scenario: toScenarioDto(row, { counts: NO_CHILDREN, costUsd: 0 }) };
}

/** R4 — top-level settings keys replace stored ones (PD-25); question/template lock after a world. */
export async function updateScenario(
  id: string,
  patch: UpdateScenarioInput,
): Promise<UpdateScenarioResult> {
  const repos = await getRepositories();
  const row = await repos.transaction(async (tx) => {
    const current = await requireRow(tx.scenarios.lockForUpdate(id), "Scenario");
    const touchesLocked = patch.question !== undefined || patch.template !== undefined;
    if (touchesLocked && (await tx.worlds.listByScenario(id)).length > 0) {
      throw new InvalidStateError(
        "The question and template are locked once a world exists.",
        "locked_after_world",
        current.status,
      );
    }
    const settings = patch.settings
      ? parseWith(ScenarioSettingsSchema, mergeDefined(current.settings, patch.settings))
      : undefined;
    return tx.scenarios.update(id, withoutUndefined({ ...patch, settings }));
  });
  return { scenario: await scenarioDto(repos, row) };
}

/** R5 — refused while any job writes into the scenario; not idempotent (a second call is 404). */
export async function deleteScenario(id: string): Promise<DeleteScenarioResult> {
  return (await getRepositories()).transaction(async (tx) => {
    const current = await requireRow(tx.scenarios.lockForUpdate(id), "Scenario");
    if (current.status === "ingesting" || (await tx.scenarios.activeJobCount(id)) > 0) {
      throw new InvalidStateError(
        "Stop the running jobs before deleting this scenario.",
        "jobs_active",
        current.status,
      );
    }
    const rows = await tx.scenarios.rowCounts(id);
    await tx.scenarios.remove(id);
    return { deleted: { id, rows } };
  });
}
