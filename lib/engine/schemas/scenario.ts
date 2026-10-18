import { z } from "zod";

import { ReportTemplateEnum, RunPresetEnum } from "./enums";

/** `scenarios.settings` (DATA_MODEL.md section 5). Shares are percentages that sum to 100. */
export const LIBRARY_SEGMENT_IDS = [
  "NEW",
  "REG",
  "IMP",
  "COMP",
  "ENTH",
  "SENIOR",
  "VALUE",
  "GIFT",
] as const;
export const LibrarySegmentIdEnum = z.enum(LIBRARY_SEGMENT_IDS);
export type LibrarySegmentId = z.infer<typeof LibrarySegmentIdEnum>;

const sumsTo100 = (values: readonly number[]): boolean =>
  Math.abs(values.reduce((sum, value) => sum + value, 0) - 100) <= 0.1;

export const UserSegmentSchema = z.object({
  name: z.string().trim().min(2).max(40),
  share: z.number().min(1).max(60),
  description: z.string().trim().min(20).max(300),
});

/** Percent per library segment (absent = not used); the given shares sum to 100. */
export const LibrarySharesSchema = z
  .partialRecord(LibrarySegmentIdEnum, z.number().min(0).max(100))
  .refine((shares) => sumsTo100(Object.values(shares)), "library shares must sum to 100");

/** 4-8 user-defined segments whose shares (percent) sum to 100. */
export const UserSegmentsSchema = z
  .array(UserSegmentSchema)
  .min(4)
  .max(8)
  .refine(
    (segments) => sumsTo100(segments.map((segment) => segment.share)),
    "user segment shares must sum to 100",
  );

export const ScenarioSettingsSchema = z.object({
  populationSize: z.int().min(20).max(300).default(80),
  segmentSource: z.enum(["seeds", "library", "user"]).default("seeds"),
  libraryShares: LibrarySharesSchema.optional(),
  userSegments: UserSegmentsSchema.optional(),
  defaultReportTemplate: ReportTemplateEnum.default("market_pulse"),
  defaultPreset: RunPresetEnum.default("standard"),
});
export type ScenarioSettings = z.infer<typeof ScenarioSettingsSchema>;
