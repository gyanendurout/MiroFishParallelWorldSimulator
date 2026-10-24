"use server";

/**
 * TEMPORARY stand-ins for `features/scenarios/actions.ts` (Lane B T3.2): API.md §7.2 names, R1/R4/R5 rules and the
 * §1.1 envelope, backed by the in-memory stub store. Switching the imports to `./actions` is the whole removal.
 */
import { revalidatePath } from "next/cache";

import { SCENARIO_TEMPLATE_IDS } from "@/lib/engine/schemas/enums";
import {
  ConflictError,
  isAppError,
  NotFoundError,
  toAppError,
  ValidationError,
} from "@/lib/utils/errors";
import { newId } from "@/lib/utils/ids";

import type {
  ApiResult,
  CreateScenarioBody,
  ScenarioDto,
  UpdateScenarioBody,
} from "./contract-stub";
import { newStubScenario, stubDb, toScenarioDto, type StubScenario } from "./stub-db";

const QUESTION = { min: 20, max: 300 } as const;
const TITLE_MAX = 120;
const DEFAULT_TITLE_CHARS = 80;
const VALIDATION_MESSAGE = "Some fields need attention.";

async function attempt<T>(fn: () => T): Promise<ApiResult<T>> {
  try {
    return { ok: true, data: fn() };
  } catch (error) {
    return (isAppError(error) ? error : toAppError(error)).toEnvelope();
  }
}

function invalid(path: string, message: string): ValidationError {
  return new ValidationError(VALIDATION_MESSAGE, { issues: [{ path, message, code: "custom" }] });
}

function checkQuestionAndTemplate(body: Pick<UpdateScenarioBody, "question" | "template">): void {
  const length = body.question?.trim().length;
  if (length !== undefined && (length < QUESTION.min || length > QUESTION.max)) {
    throw invalid("question", "Write a question of 20–300 characters.");
  }
  const templates: readonly string[] = SCENARIO_TEMPLATE_IDS;
  if (body.template !== undefined && !templates.includes(body.template)) {
    throw invalid("template", "Pick a template.");
  }
}

const toDto = toScenarioDto;

export async function createScenarioAction(
  input: CreateScenarioBody,
): Promise<ApiResult<{ scenario: ScenarioDto }>> {
  return attempt(() => {
    checkQuestionAndTemplate(input);
    const db = stubDb();
    const replayed = input.requestId ? db.requests.get(input.requestId) : undefined;
    const existing = replayed ? db.scenarios.get(replayed) : undefined;
    if (existing) return { scenario: toDto(existing) };
    const question = input.question.trim();
    const title = (input.title ?? question.slice(0, DEFAULT_TITLE_CHARS)).slice(0, TITLE_MAX);
    const settings = { populationSize: 80, segmentSource: "seeds" as const, ...input.settings };
    const scenario = newStubScenario(
      { id: newId(), question, template: input.template, title, settings },
      new Date().toISOString(),
    );
    db.scenarios.set(scenario.id, scenario);
    if (input.requestId) db.requests.set(input.requestId, scenario.id);
    revalidatePath("/");
    return { scenario: toDto(scenario) };
  });
}

export async function updateScenarioAction(
  id: string,
  patch: UpdateScenarioBody,
): Promise<ApiResult<{ scenario: ScenarioDto }>> {
  return attempt(() => {
    const db = stubDb();
    const stored = db.scenarios.get(id);
    if (!stored) throw new NotFoundError("Scenario");
    checkQuestionAndTemplate(patch);
    const next: StubScenario = {
      ...stored,
      ...(patch.title === undefined ? {} : { title: patch.title.slice(0, TITLE_MAX) }),
      ...(patch.description === undefined ? {} : { description: patch.description }),
      ...(patch.question === undefined ? {} : { question: patch.question.trim() }),
      ...(patch.template === undefined ? {} : { template: patch.template }),
      settings: { ...stored.settings, ...patch.settings },
      updatedAt: new Date().toISOString(),
    };
    db.scenarios.set(id, next);
    revalidatePath("/");
    return { scenario: toDto(next) };
  });
}

export async function deleteScenarioAction(
  id: string,
): Promise<ApiResult<{ deleted: { id: string; rows: Record<string, number> } }>> {
  return attempt(() => {
    const db = stubDb();
    const stored = db.scenarios.get(id);
    if (!stored) throw new NotFoundError("Scenario");
    if (stored.lastRunGroup?.status === "running" || stored.lastRunGroup?.status === "queued") {
      throw new ConflictError("A run is still in progress.", "jobs_active");
    }
    const seedIds = [...db.seeds].filter(([, seed]) => seed.scenarioId === id).map(([key]) => key);
    for (const seedId of seedIds) db.seeds.delete(seedId);
    db.scenarios.delete(id);
    revalidatePath("/");
    return { deleted: { id, rows: { scenarios: 1, seeds: seedIds.length } } };
  });
}
