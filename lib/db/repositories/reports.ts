import { and, desc, eq, inArray, or, sql } from "drizzle-orm";

import {
  ErrorInfoSchema,
  JobProgressSchema,
  type ErrorInfo,
  type JobProgress,
} from "@/lib/engine/schemas/common";
import type { ReportStatus } from "@/lib/engine/schemas/enums";
import { EvidencePackSchema, type EvidencePack } from "@/lib/engine/schemas/evidence";
import {
  BottomLineSchema,
  PredictionSchema,
  ReportAuditSchema,
  ReportSectionSchema,
  VerdictSchema,
  type BottomLine,
  type Prediction,
  type ReportAudit,
  type ReportSection,
  type Verdict,
} from "@/lib/engine/schemas/report";
import { NotFoundError } from "@/lib/utils/errors";

import type { Database } from "../client";
import { reports } from "../schema";
import { REPORT_TRANSITIONS, assertTransition } from "../transitions";
import { firstOrThrow, parseForWrite, parseJson, parseOptional } from "./helpers";
import { appendStatusChange } from "./job-events";

type Row = typeof reports.$inferSelect;
export type ReportRecord = Omit<
  Row,
  "sections" | "predictions" | "verdict" | "bottomLine" | "evidencePack" | "audit" | "error"
> & {
  readonly sections: ReportSection[];
  readonly predictions: Prediction[];
  readonly verdict: Verdict | null;
  readonly bottomLine: BottomLine | null;
  readonly evidencePack: EvidencePack | null;
  readonly audit: ReportAudit | null;
  readonly error: ErrorInfo | null;
};
export type NewReportRecord = Pick<
  typeof reports.$inferInsert,
  | "scenarioId"
  | "runGroupId"
  | "compareRunGroupIds"
  | "template"
  | "title"
  | "isMock"
  | "promptVersion"
  | "seed"
  | "requestId"
  | "modelIds"
>;
/** Raw update: no state-machine check and no status event (use transitionReport for those). */
export interface ReportPatch {
  readonly status?: ReportStatus;
  readonly error?: ErrorInfo | null;
  readonly title?: string;
  readonly predictions?: Prediction[];
  readonly verdict?: Verdict | null;
  readonly bottomLine?: BottomLine | null;
  readonly evidencePack?: EvidencePack;
  readonly evidenceHash?: string;
  readonly audit?: ReportAudit;
  readonly markdown?: string | null;
  readonly progress?: JobProgress;
  readonly costUsd?: number;
  readonly startedAt?: Date;
  readonly completedAt?: Date;
}

function toReport(row: Row): ReportRecord {
  return {
    ...row,
    sections: parseJson(ReportSectionSchema.array(), row.sections, "reports.sections"),
    predictions: parseJson(PredictionSchema.array(), row.predictions, "reports.predictions"),
    verdict: parseOptional(VerdictSchema, row.verdict, "reports.verdict"),
    bottomLine: parseOptional(BottomLineSchema, row.bottomLine, "reports.bottom_line"),
    evidencePack: parseOptional(EvidencePackSchema, row.evidencePack, "reports.evidence_pack"),
    audit: parseOptional(ReportAuditSchema, row.audit, "reports.audit"),
    error: parseOptional(ErrorInfoSchema, row.error, "reports.error"),
    progress: parseOptional(JobProgressSchema, row.progress, "reports.progress"),
  };
}

function checkedPatch(patch: ReportPatch): ReportPatch {
  return {
    ...patch,
    ...(patch.predictions
      ? { predictions: parseForWrite(PredictionSchema.array(), patch.predictions) }
      : {}),
    ...(patch.verdict ? { verdict: parseForWrite(VerdictSchema, patch.verdict) } : {}),
    ...(patch.bottomLine ? { bottomLine: parseForWrite(BottomLineSchema, patch.bottomLine) } : {}),
    ...(patch.evidencePack
      ? { evidencePack: parseForWrite(EvidencePackSchema, patch.evidencePack) }
      : {}),
    ...(patch.audit ? { audit: parseForWrite(ReportAuditSchema, patch.audit) } : {}),
    ...(patch.progress ? { progress: parseForWrite(JobProgressSchema, patch.progress) } : {}),
  };
}

export async function createReport(db: Database, input: NewReportRecord): Promise<ReportRecord> {
  return toReport(firstOrThrow(await db.insert(reports).values(input).returning(), "Report"));
}

export async function getReport(db: Database, id: string): Promise<ReportRecord | null> {
  const [row] = await db.select().from(reports).where(eq(reports.id, id));
  return row ? toReport(row) : null;
}

export interface ReportHeader {
  readonly id: string;
  readonly scenarioId: string;
  readonly status: ReportStatus;
  readonly progress: JobProgress | null;
}

/** Id, owner, status and progress only: job progress writes never parse the whole document. */
export async function getReportHeader(db: Database, id: string): Promise<ReportHeader | null> {
  const [row] = await db
    .select({
      id: reports.id,
      scenarioId: reports.scenarioId,
      status: reports.status,
      progress: reports.progress,
    })
    .from(reports)
    .where(eq(reports.id, id));
  if (!row) return null;
  return { ...row, progress: parseOptional(JobProgressSchema, row.progress, "reports.progress") };
}

/**
 * Job progress in one conditional UPDATE: written only while the report is in one of `statuses`, so
 * a late progress write never lands after a terminal transition. Returns the header, or null when
 * the report is missing or in another status; the documents are neither read nor parsed.
 */
export async function setReportProgress(
  db: Database,
  id: string,
  progress: JobProgress,
  statuses: readonly ReportStatus[],
): Promise<ReportHeader | null> {
  const checked = parseForWrite(JobProgressSchema, progress);
  const [row] = await db
    .update(reports)
    .set({ progress: checked })
    .where(and(eq(reports.id, id), inArray(reports.status, [...statuses])))
    .returning({ id: reports.id, scenarioId: reports.scenarioId, status: reports.status });
  return row ? { ...row, progress: checked } : null;
}

export async function findReportByRequestId(
  db: Database,
  requestId: string,
): Promise<ReportRecord | null> {
  const [row] = await db.select().from(reports).where(eq(reports.requestId, requestId));
  return row ? toReport(row) : null;
}

export async function listReports(db: Database, scenarioId: string): Promise<ReportRecord[]> {
  const rows = await db
    .select()
    .from(reports)
    .where(eq(reports.scenarioId, scenarioId))
    .orderBy(desc(reports.createdAt));
  return rows.map(toReport);
}

/** Reports whose baseline or comparison set contains the run group, newest first. */
export async function listReportsByRunGroup(
  db: Database,
  runGroupId: string,
): Promise<ReportRecord[]> {
  const rows = await db
    .select()
    .from(reports)
    .where(
      or(
        eq(reports.runGroupId, runGroupId),
        sql`${runGroupId}::uuid = any(${reports.compareRunGroupIds})`,
      ),
    )
    .orderBy(desc(reports.createdAt));
  return rows.map(toReport);
}

/** The report row locked for the rest of the transaction (R25 retry). */
export async function lockReport(db: Database, id: string): Promise<ReportRecord | null> {
  const [row] = await db.select().from(reports).where(eq(reports.id, id)).for("update");
  return row ? toReport(row) : null;
}

export async function updateReport(
  db: Database,
  id: string,
  patch: ReportPatch,
): Promise<ReportRecord> {
  const rows = await db
    .update(reports)
    .set(checkedPatch(patch))
    .where(eq(reports.id, id))
    .returning();
  return toReport(firstOrThrow(rows, "Report"));
}

/** Writes one section (visible as soon as it is written); invalidates the cached Markdown export. */
export async function upsertReportSection(
  db: Database,
  id: string,
  section: ReportSection,
): Promise<ReportRecord> {
  const checked = parseForWrite(ReportSectionSchema, section);
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ sections: reports.sections })
      .from(reports)
      .where(eq(reports.id, id))
      .for("update");
    if (!current) throw new NotFoundError("Report");
    const exists = current.sections.some((s) => s.id === checked.id);
    const sections = exists
      ? current.sections.map((s) => (s.id === checked.id ? checked : s))
      : [...current.sections, checked];
    const rows = await tx
      .update(reports)
      .set({ sections, markdown: null })
      .where(eq(reports.id, id))
      .returning();
    return toReport(firstOrThrow(rows, "Report"));
  });
}

export async function transitionReport(
  db: Database,
  id: string,
  to: ReportStatus,
  patch: {
    readonly error?: ErrorInfo | null;
    readonly startedAt?: Date;
    readonly completedAt?: Date;
  } = {},
): Promise<ReportRecord> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ status: reports.status, scenarioId: reports.scenarioId })
      .from(reports)
      .where(eq(reports.id, id))
      .for("update");
    if (!current) throw new NotFoundError("Report");
    assertTransition("report", REPORT_TRANSITIONS, current.status, to);
    const rows = await tx
      .update(reports)
      .set({ ...patch, status: to })
      .where(eq(reports.id, id))
      .returning();
    if (current.status !== to) {
      await appendStatusChange(tx, {
        scenarioId: current.scenarioId,
        refType: "report",
        refId: id,
        from: current.status,
        to,
      });
    }
    return toReport(firstOrThrow(rows, "Report"));
  });
}
