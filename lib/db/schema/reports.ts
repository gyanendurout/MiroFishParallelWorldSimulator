import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { ErrorInfo, JobProgress } from "@/lib/engine/schemas/common";
import type { EvidencePack } from "@/lib/engine/schemas/evidence";
import type {
  BottomLine,
  Prediction,
  ReportAudit,
  ReportSection,
  Verdict,
} from "@/lib/engine/schemas/report";

import { costCheck, createdAt, id, timestampMs, updatedAt, usd, uuidList } from "./columns";
import { reportStatus, reportTemplate } from "./enums";
import { runGroups } from "./runs";
import { scenarios } from "./scenarios";

/** DATA_MODEL.md section 4.19: a sectioned, cited report over 1-4 run groups. */
export const reports = pgTable(
  "reports",
  {
    id: id(),
    scenarioId: uuid()
      .notNull()
      .references(() => scenarios.id, { onDelete: "cascade" }),
    runGroupId: uuid()
      .notNull()
      .references(() => runGroups.id, { onDelete: "cascade" }),
    compareRunGroupIds: uuidList(),
    template: reportTemplate().notNull(),
    status: reportStatus().notNull().default("queued"),
    title: text().notNull(),
    sections: jsonb()
      .$type<ReportSection[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    predictions: jsonb()
      .$type<Prediction[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    verdict: jsonb().$type<Verdict>(),
    bottomLine: jsonb().$type<BottomLine>(),
    evidencePack: jsonb().$type<EvidencePack>(),
    evidenceHash: text(),
    audit: jsonb().$type<ReportAudit>(),
    markdown: text(),
    /** Plan decision: API.md section 5.1 report phases need a progress column DATA_MODEL.md 4.19 lacks. */
    progress: jsonb().$type<JobProgress>(),
    isMock: boolean().notNull(),
    humanEvidenceAttached: boolean().notNull().default(false),
    modelIds: jsonb()
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    promptVersion: text().notNull(),
    seed: integer().notNull(),
    costUsd: usd(),
    error: jsonb().$type<ErrorInfo>(),
    requestId: uuid(),
    startedAt: timestampMs(),
    completedAt: timestampMs(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("reports_scenario_idx").on(t.scenarioId, t.createdAt.desc().nullsFirst()),
    index("reports_group_idx").on(t.runGroupId),
    uniqueIndex("reports_request_uq")
      .on(t.requestId)
      .where(sql`${t.requestId} is not null`),
    costCheck("reports", t.costUsd),
  ],
).enableRLS();
