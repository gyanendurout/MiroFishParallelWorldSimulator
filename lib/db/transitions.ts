import type {
  InterviewStatus,
  PartialReason,
  ReportStatus,
  RoundStatus,
  RunStatus,
  ScenarioStatus,
  WorldStatus,
} from "@/lib/engine/schemas/enums";
import { InvalidStateError } from "@/lib/utils/errors";

/** Allowed next states per state (DATA_MODEL.md section 8). */
export type Machine<S extends string> = Readonly<Record<S, readonly S[]>>;

export const SCENARIO_TRANSITIONS: Machine<ScenarioStatus> = {
  draft: ["ingesting"],
  ingesting: ["ready", "failed"],
  ready: ["ingesting"],
  failed: ["ingesting"],
};
export const WORLD_TRANSITIONS: Machine<WorldStatus> = {
  queued: ["building"],
  building: ["ready", "failed"],
  ready: ["queued"],
  failed: ["queued"],
};
export const RUN_TRANSITIONS: Machine<RunStatus> = {
  queued: ["running", "cancelled"],
  running: ["completed", "completed_partial", "failed", "cancelled"],
  completed: [],
  completed_partial: [],
  failed: ["queued"],
  cancelled: ["queued"],
};
export const ROUND_TRANSITIONS: Machine<RoundStatus> = {
  pending: ["running"],
  running: ["settled"],
  settled: [],
};
export const REPORT_TRANSITIONS: Machine<ReportStatus> = {
  queued: ["generating"],
  generating: ["ready", "partial", "failed"],
  ready: [],
  partial: ["generating"],
  failed: ["queued"],
};
export const INTERVIEW_TRANSITIONS: Machine<InterviewStatus> = {
  active: [],
  queued: ["running"],
  running: ["completed", "failed"],
  completed: [],
  failed: ["queued"],
};

/** Staying in the same state is always allowed, so a retried or resumed step is a no-op. */
export function canTransition<S extends string>(machine: Machine<S>, from: S, to: S): boolean {
  return from === to || machine[from].includes(to);
}

export function assertTransition<S extends string>(
  aggregate: string,
  machine: Machine<S>,
  from: S,
  to: S,
): void {
  if (canTransition(machine, from, to)) return;
  throw new InvalidStateError(
    `Cannot move ${aggregate} from ${from} to ${to}.`,
    "invalid_transition",
    from,
  );
}

/** Statuses in which a replica no longer runs; only `failed` and `cancelled` resume (DATA_MODEL.md 8.3). */
export const TERMINAL_RUN_STATUSES: readonly RunStatus[] = [
  "completed",
  "completed_partial",
  "failed",
  "cancelled",
];

export interface RunOutcome {
  readonly status: RunStatus;
  readonly partialReason: PartialReason | null;
}

/** Group status from its replicas; the first matching row of DATA_MODEL.md section 8.3 wins. */
export function deriveGroupStatus(runs: readonly RunOutcome[]): RunOutcome {
  const has = (status: RunStatus): boolean => runs.some((r) => r.status === status);
  if (runs.every((r) => r.status === "queued")) return { status: "queued", partialReason: null };
  if (has("queued") || has("running")) return { status: "running", partialReason: null };
  if (runs.every((r) => r.status === "completed"))
    return { status: "completed", partialReason: null };
  if (has("completed") || has("completed_partial")) {
    const incomplete = runs.filter((r) => r.status !== "completed");
    const reasons = new Set(
      incomplete.map((r) => (r.status === "completed_partial" ? r.partialReason : null)),
    );
    const [only] = [...reasons];
    const shared = reasons.size === 1 && only ? only : "replicas_incomplete";
    return { status: "completed_partial", partialReason: shared };
  }
  if (has("failed")) return { status: "failed", partialReason: null };
  return { status: "cancelled", partialReason: null };
}
