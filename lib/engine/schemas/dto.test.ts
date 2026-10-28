import { describe, expect, it } from "vitest";

import type {
  AgentRecord,
  PostView,
  ReportRecord,
  RoundRecord,
  RunEventRecord,
  ScenarioRecord,
  SeedRecord,
} from "@/lib/db/repositories";

import {
  toAgentSummaryDto,
  toPostDto,
  toReportDto,
  toReportSummaryDto,
  toRoundDto,
  toRunEventDto,
  toScenarioSummaryDto,
  toSeedDto,
} from "./dto";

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

describe("DTO projections, part 2 (T3.3)", () => {
  it("strips metrics.bySegment only when asked", () => {
    const round = {
      round: 1,
      simStartMinute: 540,
      hours: 12,
      status: "settled",
      activeCount: 5,
      llmCalls: 5,
      costUsd: 0,
      metrics: { intentMean: 0.4, bySegment: { COMP: {} } },
    } as unknown as RoundRecord;
    expect(toRoundDto(round, true).metrics).toHaveProperty("bySegment");
    expect(toRoundDto(round, false).metrics).not.toHaveProperty("bySegment");
    expect(toRoundDto(round, false).simLabel).toBe("Day 1 · 09:00");
  });

  it("labels run events by simulated time and never exposes an agent's system prompt", () => {
    const event = {
      id: "e1",
      ordinal: 0,
      simMinute: 2 * 1440 + 540,
      round: 8,
      authorKind: "brand",
      authorAgentId: null,
      authorLabel: "Brand",
      platform: "feed",
      communitySlug: null,
      title: "Price reveal",
      content: "x",
      aboutSubject: true,
      sentiment: 0.6,
      variables: {},
      reachBoost: 1.5,
      targetSegments: [],
    } as unknown as RunEventRecord;
    expect(toRunEventDto(event).simLabel).toBe("Day 3 · 09:00");
    const agent = {
      id: "a1",
      index: 0,
      name: "Ada",
      handle: "@ada_01",
      segmentId: "COMP",
      actorRole: null,
      activityTier: "regular",
      influenceTier: "micro",
      attributes: {},
      persona: {},
      baseline: {},
      promptTokens: 900,
      systemPrompt: "secret prefix",
    } as unknown as AgentRecord;
    expect(toAgentSummaryDto(agent)).not.toHaveProperty("systemPrompt");
  });

  it("lists the baseline first in a report and omits the evidence pack", () => {
    const report = {
      id: "r1",
      scenarioId: "c1",
      runGroupId: "a",
      compareRunGroupIds: ["b"],
      evidencePack: { big: true },
      markdown: "# x",
      createdAt: new Date("2026-10-18T09:00:00.000Z"),
      completedAt: null,
    } as unknown as ReportRecord;
    const dto = toReportDto(report);
    expect(dto.runGroupIds).toEqual(["a", "b"]);
    expect(dto).not.toHaveProperty("evidencePack");
    expect(dto).not.toHaveProperty("markdown");
  });

  it("projects a post with its title, author fallback and a short quote excerpt", () => {
    const view = {
      id: "p1",
      seq: 3,
      round: 1,
      simMinute: 600,
      platform: "forum",
      kind: "post",
      communitySlug: "gear-talk",
      authorAgentId: null,
      authorLabel: null,
      parentPostId: null,
      rootPostId: null,
      quotedPostId: "p0",
      title: "Is it worth it?",
      content: "x",
      sentiment: 0,
      topics: [],
      mentionsSubject: true,
      brandMentions: [],
      likeCount: 2,
      replyCount: 1,
      repostCount: 0,
      quoteCount: 0,
      exposureCount: 9,
      engagement: 3,
      runEventId: null,
      author: null,
      quoted: { id: "p0", seq: 1, content: "y".repeat(300), handle: "@ada_01" },
    } as unknown as PostView;
    const dto = toPostDto(view);
    expect(dto).toMatchObject({
      title: "Is it worth it?",
      simLabel: "Day 1 · 10:00",
      author: { label: "Narrator" },
      counts: { likes: 2, exposures: 9 },
    });
    expect(dto.quoted?.excerpt).toHaveLength(140);
    expect(toPostDto({ ...view, title: null })).not.toHaveProperty("title");
  });
});
