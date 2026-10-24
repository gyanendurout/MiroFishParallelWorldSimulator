/**
 * TEMPORARY contract stub (phase 4 plan §0.3 gate; remove when Lane B T3.2 lands, at the latest in T4.7.5).
 * `SeedDto` (lib/engine/schemas, API.md R3/R6) and `ApiResult` (lib/utils/api.ts, API.md §1.1) are not on main yet;
 * these are their documented shapes, so the removal is an import swap.
 */
import type { AppErrorEnvelope } from "@/lib/utils/errors";

export type ApiResult<T> = { readonly ok: true; readonly data: T } | AppErrorEnvelope;
export type ApiError = AppErrorEnvelope["error"];

/** API.md R3: never `content_text`; a 500-character `preview` is included. */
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

/** API.md R6 response. */
export type AddSeedsResult = Readonly<{
  seeds: readonly SeedDto[];
  rejected: readonly Readonly<{
    filename: string;
    error: Readonly<{ code: string; message: string }>;
  }>[];
}>;
