import { z } from "zod";

import { ReportTemplateEnum, RunPresetEnum } from "./enums";
import { SHARE_MAX, SHARE_MIN } from "./population";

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

const PERCENT = 100;
/** One segment's share in percent: the population spec's [SHARE_MIN, SHARE_MAX] (2-60). */
const SEGMENT_PERCENT_MIN = Math.round(SHARE_MIN * PERCENT);
const SEGMENT_PERCENT_MAX = Math.round(SHARE_MAX * PERCENT);
/** A population spec has 4-8 segments (PopulationSpecSchema). */
const MIN_SEGMENTS = 4;
const MAX_SEGMENTS = 8;

const sumsTo100 = (values: readonly number[]): boolean =>
  Math.abs(values.reduce((sum, value) => sum + value, 0) - PERCENT) <= 0.1;

export const UserSegmentSchema = z.object({
  name: z.string().trim().min(2).max(40),
  /** Whole percent. */
  share: z.int().min(SEGMENT_PERCENT_MIN).max(SEGMENT_PERCENT_MAX),
  description: z.string().trim().min(20).max(300),
});
export type UserSegment = z.infer<typeof UserSegmentSchema>;

/** Percent per used library segment (absent = not used): 4-8 segments of 2-60 that sum to 100. */
export const LibrarySharesSchema = z
  .partialRecord(LibrarySegmentIdEnum, z.number().min(SEGMENT_PERCENT_MIN).max(SEGMENT_PERCENT_MAX))
  .refine((shares) => {
    const used = Object.keys(shares).length;
    return used >= MIN_SEGMENTS && used <= MAX_SEGMENTS;
  }, `use between ${MIN_SEGMENTS} and ${MAX_SEGMENTS} library segments`)
  .refine((shares) => sumsTo100(Object.values(shares)), "library shares must sum to 100");
export type LibraryShares = z.infer<typeof LibrarySharesSchema>;

/** 4-8 user-defined segments whose shares (whole percent) sum to 100. */
export const UserSegmentsSchema = z
  .array(UserSegmentSchema)
  .min(MIN_SEGMENTS)
  .max(MAX_SEGMENTS)
  .refine(
    (segments) => sumsTo100(segments.map((segment) => segment.share)),
    "user segment shares must sum to 100",
  );
export type UserSegments = z.infer<typeof UserSegmentsSchema>;

/** Population size N (FR-WLD-02): default 80, range 20-300. */
const POPULATION_MIN = 20;
const POPULATION_MAX = 300;
const DEFAULT_POPULATION = 80;

/** The plain field schemas, shared by the stored settings and the request patch. */
const SETTINGS_FIELDS = {
  populationSize: z.int().min(POPULATION_MIN).max(POPULATION_MAX),
  segmentSource: z.enum(["seeds", "library", "user"]),
  libraryShares: LibrarySharesSchema,
  userSegments: UserSegmentsSchema,
  defaultReportTemplate: ReportTemplateEnum,
  defaultPreset: RunPresetEnum,
};

/**
 * Request settings (API.md R1 and R4): every field optional and none defaulted, so `parse({})` is
 * `{}` and `{ ...templateDefaults, ...patch }` or `{ ...stored, ...patch }` keeps every unsent
 * choice. The merged object is then parsed with `ScenarioSettingsSchema`.
 */
export const ScenarioSettingsPatchSchema = z.object(SETTINGS_FIELDS).partial();
export type ScenarioSettingsPatch = z.infer<typeof ScenarioSettingsPatchSchema>;

/**
 * The settings object with its defaults and without the segment-source rule (Zod refuses
 * `.partial()` on a refined object). Stored settings are always parsed with `ScenarioSettingsSchema`.
 */
export const ScenarioSettingsBaseSchema = z.object({
  populationSize: SETTINGS_FIELDS.populationSize.default(DEFAULT_POPULATION),
  segmentSource: SETTINGS_FIELDS.segmentSource.default("seeds"),
  libraryShares: SETTINGS_FIELDS.libraryShares.optional(),
  userSegments: SETTINGS_FIELDS.userSegments.optional(),
  defaultReportTemplate: SETTINGS_FIELDS.defaultReportTemplate.default("market_pulse"),
  defaultPreset: SETTINGS_FIELDS.defaultPreset.default("standard"),
});
export type ScenarioSettingsBase = z.infer<typeof ScenarioSettingsBaseSchema>;

/** `segmentSource: "library"` needs `libraryShares`; `"user"` needs `userSegments`. */
export const ScenarioSettingsSchema = ScenarioSettingsBaseSchema.superRefine((settings, ctx) => {
  if (settings.segmentSource === "library" && settings.libraryShares === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["libraryShares"],
      message: 'segmentSource "library" requires libraryShares',
    });
  }
  if (settings.segmentSource === "user" && settings.userSegments === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["userSegments"],
      message: 'segmentSource "user" requires userSegments',
    });
  }
});
export type ScenarioSettings = z.infer<typeof ScenarioSettingsSchema>;
