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
  "run/replica.requested": z.object({
    runGroupId: z.uuid(),
    runId: z.uuid(),
    resume: z.boolean(),
    /** The dispatch this job serves (the fence, API.md section 6.1); the dispatcher always sets it. */
    dispatchCount: z.int().min(1).optional(),
  }),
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
  /** A replica's follow-up dispatch request after finalize or failure (D55): one per dispatch of the replica. */
  runFollowUp: (runId: string, dispatchCount: number) => `run-followup:${runId}:${dispatchCount}`,
  runReplica: (runId: string, dispatchCount: number) => `run-replica:${runId}:${dispatchCount}`,
  /** One per dispatch, so a cancel after a resume is not deduplicated away (review M1). */
  runCancel: (runId: string, dispatchCount?: number) =>
    dispatchCount === undefined ? `run-cancel:${runId}` : `run-cancel:${runId}:${dispatchCount}`,
  report: (reportId: string, attempt: number) => `report:${reportId}:${attempt}`,
  panel: (interviewId: string, attempt: number) => `panel:${interviewId}:${attempt}`,
} as const;

/** The payload schema of event `name` (the indexed schema type does not narrow by itself). */
const schemaOf = <N extends JobEventName>(name: N): z.ZodType<JobEventMap[N]> =>
  JOB_EVENT_SCHEMAS[name] as unknown as z.ZodType<JobEventMap[N]>;

/** Builds a validated event; an invalid payload is a programming error and throws. */
export function jobEvent<N extends JobEventName>(
  name: N,
  data: JobEventMap[N],
  id: string,
): JobEvent<N> {
  return { name, data: schemaOf(name).parse(data), id };
}

export function parseJobEvent<N extends JobEventName>(
  name: N,
  raw: { readonly id?: string; readonly data: unknown },
): JobEvent<N> {
  return { name, data: schemaOf(name).parse(raw.data), id: raw.id ?? "" };
}

/** parseJobEvent without throwing: null for an invalid payload (failure handlers must not throw). */
export function tryParseJobEvent<N extends JobEventName>(
  name: N,
  raw: { readonly id?: string; readonly data: unknown },
): JobEvent<N> | null {
  const result = schemaOf(name).safeParse(raw.data);
  return result.success ? { name, data: result.data, id: raw.id ?? "" } : null;
}
