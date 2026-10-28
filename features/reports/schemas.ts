import { z } from "zod";

import { ReportTemplateEnum } from "@/lib/engine/schemas";

/** More than MAX_REPORT_GROUPS (4) is 422 in the command (PD-6). */
export const CreateReportBody = z.strictObject({
  requestId: z.uuid().optional(),
  runGroupIds: z.array(z.uuid()).min(1),
  template: ReportTemplateEnum.optional(),
  title: z.string().trim().min(1).max(160).optional(),
});
export type CreateReportBody = z.infer<typeof CreateReportBody>;

export const RetryReportBody = z.strictObject({
  sectionIds: z.array(z.string().min(1).max(40)).min(1).max(20).optional(),
});
export type RetryReportBody = z.infer<typeof RetryReportBody>;

export const ExportQuery = z.object({
  format: z.enum(["md", "csv"]),
  table: z.string().min(1).max(80).optional(),
});
export type ExportQuery = z.infer<typeof ExportQuery>;
