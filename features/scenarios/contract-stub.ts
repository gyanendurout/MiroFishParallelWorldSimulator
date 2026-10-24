/**
 * TEMPORARY contract stub (phase 4 plan §0.3 gate; remove when Lane B T3.2 lands, at the latest in T4.7.5).
 *
 * C1 and C2 are not on main yet: `ScenarioSummaryDto` / `ScenarioDto` (lib/engine/schemas, Lane A) and `ApiResult`
 * (lib/utils/api.ts, Lane B). These are the documented API.md R1–R3 and §1.1 shapes, so swapping the imports to the
 * real modules is the whole removal. Nothing here may grow beyond what the docs say.
 */
import type { ScenarioSettingsPatch } from "@/lib/engine/schemas/scenario";
import type { AppErrorEnvelope } from "@/lib/utils/errors";

/** API.md §1.1. */
export type ApiOk<T> = { readonly ok: true; readonly data: T };
export type ApiErr = AppErrorEnvelope;
export type ApiResult<T> = ApiOk<T> | ApiErr;

export type ScenarioStatus = "draft" | "ingesting" | "ready" | "failed";
export type RunGroupStatus =
  "queued" | "running" | "completed" | "completed_partial" | "failed" | "cancelled";

/** API.md R2. */
export type ScenarioSummaryDto = Readonly<{
  id: string;
  title: string;
  question: string;
  template: string;
  status: ScenarioStatus;
  costUsd: number;
  updatedAt: string;
  lastRunGroup: Readonly<{
    id: string;
    label: string;
    status: RunGroupStatus;
    completedAt: string | null;
  }> | null;
  exampleKey: string | null;
}>;

/** API.md R1/R3 (`ScenarioDto` includes `progress` and `error`). */
export type ScenarioDto = Readonly<{
  id: string;
  title: string;
  question: string;
  description: string | null;
  template: string;
  status: ScenarioStatus;
  settings: ScenarioSettingsPatch;
  seed: number;
  knowledgeStale: boolean;
  costUsd: number;
  progress: Readonly<{ phase: string; done: number; total: number }> | null;
  error: Readonly<{ code: string; message: string }> | null;
  exampleKey: string | null;
  createdAt: string;
  updatedAt: string;
}>;

/** API.md R3 `SeedDto` (never `content_text`; a 500-character `preview`). */
export type SeedDto = Readonly<{
  id: string;
  kind: "file" | "url" | "text";
  title: string;
  filename: string | null;
  sourceUrl: string | null;
  finalUrl: string | null;
  fetchedAt: string | null;
  byteSize: number | null;
  charCount: number;
  wordCount: number;
  parseWarnings: readonly string[];
  extractedAt: string | null;
  createdAt: string;
  preview: string;
}>;

/** API.md R1 body (`settings` = ScenarioSettingsPatchSchema). */
export type CreateScenarioBody = Readonly<{
  requestId?: string;
  question: string;
  template: string;
  title?: string;
  description?: string;
  settings?: ScenarioSettingsPatch;
}>;

/** API.md R4 body. */
export type UpdateScenarioBody = Readonly<{
  title?: string;
  description?: string;
  question?: string;
  template?: string;
  settings?: ScenarioSettingsPatch;
}>;
