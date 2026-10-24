import { z } from "zod";

import {
  ScenarioSettingsPatchSchema,
  ScenarioStatusEnum,
  ScenarioTemplateEnum,
} from "@/lib/engine/schemas";
import { LimitParam } from "@/lib/utils/pagination";

/** Exclusive bound: replica seeds base + 0..6 stay below 2^31 (DATA_MODEL §4.1). */
export const SCENARIO_SEED_LIMIT = 2 ** 31 - 8;

const Question = z.string().trim().min(20).max(300);
const Title = z.string().trim().min(1).max(120);
const Description = z.string().max(2000);
const SubjectHint = z.string().trim().max(80);
/** Defaults-free and strict (T1.7 review ruling): unknown keys are 400, unsent keys keep their values. */
const SettingsPatch = ScenarioSettingsPatchSchema.strict();

export const CreateScenarioBody = z.strictObject({
  requestId: z.uuid().optional(),
  question: Question,
  template: ScenarioTemplateEnum,
  title: Title.optional(),
  description: Description.optional(),
  subjectHint: SubjectHint.optional(),
  /** Addendum G6: becomes scenarios.seed (default: crypto random). */
  seed: z
    .int()
    .min(0)
    .max(SCENARIO_SEED_LIMIT - 1)
    .optional(),
  settings: SettingsPatch.optional(),
});
export type CreateScenarioBody = z.input<typeof CreateScenarioBody>;
export type CreateScenarioInput = z.output<typeof CreateScenarioBody>;

/** question and template only while the scenario has no world (R4). */
export const UpdateScenarioBody = z.strictObject({
  title: Title.optional(),
  description: Description.nullable().optional(),
  subjectHint: SubjectHint.nullable().optional(),
  settings: SettingsPatch.optional(),
  question: Question.optional(),
  template: ScenarioTemplateEnum.optional(),
});
export type UpdateScenarioBody = z.input<typeof UpdateScenarioBody>;
export type UpdateScenarioInput = z.output<typeof UpdateScenarioBody>;

export const ListScenariosQuery = z.object({
  cursor: z.string().min(1).max(512).optional(),
  limit: LimitParam,
  status: ScenarioStatusEnum.optional(),
  template: ScenarioTemplateEnum.optional(),
});
export type ListScenariosQuery = z.output<typeof ListScenariosQuery>;
