import { describe, expect, it } from "vitest";

import type { ReportRecord, ScenarioRecord, SeedRecord } from "@/lib/db/repositories";

import { toReportSummaryDto, toScenarioSummaryDto, toSeedDto } from "./dto";

const at = new Date("2026-10-18T09:00:00.000Z");

describe("DTO projections (API.md §3)", () => {
  it("never exposes seed text beyond a 500-character preview", () => {
    const seed = {
      id: "s1",
      scenarioId: "c1",
      kind: "text",
      title: "Facts",
      filename: null,
      mimeType: null,
      sourceUrl: null,
      finalUrl: null,
      fetchedAt: null,
      byteSize: null,
      charCount: 900,
      wordCount: 150,
      tokenEstimate: 225,
      contentText: "x".repeat(900),
      contentHash: "h",
      parseWarnings: [],
      extractedAt: null,
      createdAt: at,
    } as unknown as SeedRecord;
    const dto = toSeedDto(seed);
    expect(dto).not.toHaveProperty("contentText");
    expect(dto).not.toHaveProperty("contentHash");
    expect([dto.preview.length, dto.createdAt]).toEqual([500, "2026-10-18T09:00:00.000Z"]);
  });

  it("lists the baseline first in a report summary", () => {
    const report = {
      id: "r1",
      template: "launch_pricing_memo",
      status: "queued",
      title: "T",
      runGroupId: "a",
      compareRunGroupIds: ["b", "c"],
      createdAt: at,
    } as unknown as ReportRecord;
    expect(toReportSummaryDto(report).runGroupIds).toEqual(["a", "b", "c"]);
  });

  it("adds the dashboard stats to a scenario summary (addendum G9)", () => {
    const row = {
      id: "c1",
      title: "T",
      question: "Q",
      template: "custom",
      status: "ready",
      exampleKey: null,
      updatedAt: at,
    } as unknown as ScenarioRecord;
    const dto = toScenarioSummaryDto(row, {
      costUsd: 1.25,
      runGroupCount: 2,
      lastRunAt: at,
      worldStatus: "ready",
      lastRunGroup: { id: "g1", label: "Baseline", status: "completed", completedAt: null },
    });
    expect(dto).toMatchObject({
      costUsd: 1.25,
      totalCostUsd: 1.25,
      runGroupCount: 2,
      lastRunAt: "2026-10-18T09:00:00.000Z",
      worldStatus: "ready",
      lastRunGroup: { id: "g1", completedAt: null },
    });
  });
});
