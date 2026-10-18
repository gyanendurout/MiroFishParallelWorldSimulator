import { z } from "zod";

/** Shared building blocks for every schema file (DATA_MODEL.md section 5). */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SlugSchema = z.string().max(32).regex(SLUG_PATTERN);
export const SegmentIdSchema = z.string().regex(/^[A-Z][A-Z0-9_]{1,11}$/);
export const HandleSchema = z.string().regex(/^@[a-z0-9_]{3,20}$/);
export const IsoDateTimeSchema = z.iso.datetime({ offset: true });
export const UnitSchema = z.number().min(0).max(1);
export const SignedUnitSchema = z.number().min(-1).max(1);
export const UsdSchema = z.number().min(0);

export const ErrorInfoSchema = z.object({
  code: z.string().min(1).max(64),
  message: z.string().max(500),
  step: z.string().max(80).optional(),
  attempt: z.int().min(1).optional(),
  at: IsoDateTimeSchema,
});
export type ErrorInfo = z.infer<typeof ErrorInfoSchema>;

export const JobProgressSchema = z.object({
  phase: z.string().min(1).max(40),
  done: z.int().min(0),
  total: z.int().min(0),
  message: z.string().max(200).optional(),
  updatedAt: IsoDateTimeSchema,
});
export type JobProgress = z.infer<typeof JobProgressSchema>;

export const WORLD_VAR_KEY_PATTERN = /^[a-z][a-z0-9_]{0,31}$/;
export const MAX_WORLD_VARS = 12;
export const WorldVarValueSchema = z.union([z.string().max(80), z.number(), z.boolean()]);
export const WorldVarsSchema = z
  .record(z.string().regex(WORLD_VAR_KEY_PATTERN), WorldVarValueSchema)
  .refine(
    (vars) => Object.keys(vars).length <= MAX_WORLD_VARS,
    `at most ${MAX_WORLD_VARS} world variables`,
  );
export type WorldVarValue = z.infer<typeof WorldVarValueSchema>;
export type WorldVars = z.infer<typeof WorldVarsSchema>;

/** Wire form of world variables: models cannot emit records (ENGINE.md section 0.3). */
export const WorldVarsLLMSchema = z.array(
  z.object({
    key: z.string(),
    value: z.string().describe("the value as text: a number, true/false or words"),
  }),
);
export type WorldVarsLLM = z.infer<typeof WorldVarsLLMSchema>;
