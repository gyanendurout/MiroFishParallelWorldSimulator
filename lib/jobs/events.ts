import { z } from "zod";

/** Event payloads (API.md section 6.1); the first line of every job handler parses them. */
export const JOB_EVENT_SCHEMAS = {
  "scenario/extract.requested": z.object({ scenarioId: z.uuid() }),
  "world/build.requested": z.object({
    scenarioId: z.uuid(),
    worldId: z.uuid(),
    reuseSpec: z.boolean(),
  }),
  "run/start.requested": z.object({ runGroupId: z.uuid() }),
  "run/replica.requested": z.object({ runGroupId: z.uuid(), runId: z.uuid(), resume: z.boolean() }),
  "run/cancel.requested": z.object({ runGroupId: z.uuid(), runId: z.uuid() }),
  "report/generate.requested": z.object({
    reportId: z.uuid(),
    sectionIds: z.array(z.string().min(1)).optional(),
  }),
  "interview/panel.requested": z.object({ interviewId: z.uuid() }),
} as const;

export type JobEventMap = {
  [N in keyof typeof JOB_EVENT_SCHEMAS]: z.infer<(typeof JOB_EVENT_SCHEMAS)[N]>;
};
export type JobEventName = keyof JobEventMap;
export interface JobEvent<N extends JobEventName = JobEventName> {
  readonly name: N;
  readonly data: JobEventMap[N];
  /** Deterministic dedupe id (API.md section 6.1), e.g. "run-replica:<runId>:<dispatchCount>". */
  readonly id: string;
}

/** Event ids from API.md section 6.1: a retried request cannot start a job twice (24 h dedupe). */
export const eventIds = {
  extract: (scenarioId: string, attempt: number) => `extract:${scenarioId}:${attempt}`,
  worldBuild: (worldId: string, attempt: number) => `world-build:${worldId}:${attempt}`,
  runStart: (runGroupId: string) => `run-start:${runGroupId}`,
  runReplica: (runId: string, dispatchCount: number) => `run-replica:${runId}:${dispatchCount}`,
  runCancel: (runId: string) => `run-cancel:${runId}`,
  report: (reportId: string, attempt: number) => `report:${reportId}:${attempt}`,
  panel: (interviewId: string, attempt: number) => `panel:${interviewId}:${attempt}`,
} as const;

/** Builds a validated event; an invalid payload is a programming error and throws. */
export function jobEvent<N extends JobEventName>(
  name: N,
  data: JobEventMap[N],
  id: string,
): JobEvent<N> {
  const schema: z.ZodType<JobEventMap[N]> = JOB_EVENT_SCHEMAS[name] as unknown as z.ZodType<
    JobEventMap[N]
  >;
  return { name, data: schema.parse(data), id };
}

export function parseJobEvent<N extends JobEventName>(
  name: N,
  raw: { readonly id?: string; readonly data: unknown },
): JobEvent<N> {
  const schema = JOB_EVENT_SCHEMAS[name] as unknown as z.ZodType<JobEventMap[N]>;
  return { name, data: schema.parse(raw.data), id: raw.id ?? "" };
}
