import { describe, expect, it } from "vitest";

import { normalizeHandle, normalizePersonaBatch, normalizeSeedPostBatch } from "./agent";
import { RunProgressSchema, initialRunProgress } from "./progress";
import { RunConfigSchema } from "./run";
import {
  LibrarySharesSchema,
  ScenarioSettingsBaseSchema,
  ScenarioSettingsPatchSchema,
  ScenarioSettingsSchema,
  UserSegmentsSchema,
} from "./scenario";

const PERSONA = {
  index: 3,
  echo: { age: 41, segmentId: "REG" },
  name: "Kim Lee",
  handle: "kim_lee",
  bio: "word ".repeat(120),
  voice: { tone: "warm", verbosity: "medium" as const, emoji: "rare" as const, slang: [] },
  interests: ["drills"],
  changeMyMind: "Better spin.",
  stanceText: "Curious.",
};
const QUARTERS = { NEW: 25, REG: 25, IMP: 25, COMP: 25 };
const userSegments = (shares: readonly number[]) =>
  shares.map((share, i) => ({
    name: `Segment ${i}`,
    share,
    description: "Players described in enough words.",
  }));

describe("stored documents", () => {
  it("fills scenario settings defaults and checks that shares sum to 100", () => {
    expect(ScenarioSettingsSchema.parse({})).toEqual({
      populationSize: 80,
      segmentSource: "seeds",
      defaultReportTemplate: "market_pulse",
      defaultPreset: "standard",
    });
    expect(
      ScenarioSettingsSchema.safeParse({
        segmentSource: "library",
        libraryShares: { NEW: 50, REG: 40 },
      }).success,
    ).toBe(false);
  });

  it("bounds every user and library share to the 2-60 percent a population spec accepts", () => {
    expect(UserSegmentsSchema.safeParse(userSegments([30, 30, 20, 20])).success).toBe(true);
    expect(UserSegmentsSchema.safeParse(userSegments([1, 39, 30, 30])).success).toBe(false);
    expect(UserSegmentsSchema.safeParse(userSegments([29.5, 30.5, 20, 20])).success).toBe(false);
    expect(LibrarySharesSchema.safeParse(QUARTERS).success).toBe(true);
    expect(LibrarySharesSchema.safeParse({ NEW: 1, REG: 39, IMP: 30, COMP: 30 }).success).toBe(
      false,
    );
    expect(LibrarySharesSchema.safeParse({ NEW: 40, REG: 30, IMP: 30 }).success).toBe(false);
  });

  it("requires the shares of the chosen segment source", () => {
    const library = ScenarioSettingsSchema.safeParse({ segmentSource: "library" });
    const user = ScenarioSettingsSchema.safeParse({ segmentSource: "user" });

    expect(library.error?.issues.map((issue) => issue.path)).toEqual([["libraryShares"]]);
    expect(user.error?.issues.map((issue) => issue.path)).toEqual([["userSegments"]]);
    expect(
      ScenarioSettingsSchema.safeParse({ segmentSource: "library", libraryShares: QUARTERS })
        .success,
    ).toBe(true);
  });

  it("parses request settings without defaults, so a merged patch keeps the stored choices", () => {
    // Arrange
    const stored = ScenarioSettingsSchema.parse({
      segmentSource: "library",
      libraryShares: QUARTERS,
      defaultPreset: "thorough",
    });

    // Act
    const patch = ScenarioSettingsPatchSchema.parse({ populationSize: 120 });
    const merged = ScenarioSettingsSchema.parse({ ...stored, ...patch });

    // Assert
    expect(ScenarioSettingsPatchSchema.parse({})).toEqual({});
    expect(patch).toEqual({ populationSize: 120 });
    expect(merged).toEqual({ ...stored, populationSize: 120 });
    expect(merged).toMatchObject({ segmentSource: "library", defaultPreset: "thorough" });
  });

  it("bounds patched fields like stored ones and keeps the defaults on the base schema", () => {
    expect(ScenarioSettingsPatchSchema.safeParse({ populationSize: 5 }).success).toBe(false);
    expect(
      ScenarioSettingsPatchSchema.safeParse({ libraryShares: { NEW: 50, REG: 50 } }).success,
    ).toBe(false);
    expect(ScenarioSettingsBaseSchema.parse({})).toEqual(ScenarioSettingsSchema.parse({}));
  });

  it("starts every replica with a valid queued progress", () => {
    const progress = initialRunProgress(new Date("2026-10-18T09:00:00Z"), 16);

    expect(RunProgressSchema.parse(progress)).toMatchObject({
      version: 0,
      phase: "queued",
      totalRounds: 16,
    });
  });

  it("validates run configs against the envelope", () => {
    const config = {
      schedule: { kind: "preset", preset: "launch-week" },
      replicas: 3,
      maxActivePerRound: 40,
      models: {
        agent: "claude-haiku-5-5",
        analyst: "claude-sonnet-5-5",
        writer: "claude-sonnet-5-5",
      },
      preset: "standard",
      maxCostUsd: 2,
      maxGroupCostUsd: 10,
    };

    expect(RunConfigSchema.parse(config).narrativeEvery).toBe(4);
    expect(RunConfigSchema.safeParse({ ...config, replicas: 9 }).success).toBe(false);
    expect(
      RunConfigSchema.safeParse({ ...config, schedule: { kind: "custom", hours: [49] } }).success,
    ).toBe(false);
  });
});

describe("persona and seed-post bridges", () => {
  it("builds @handles of 3-20 safe characters", () => {
    expect(normalizeHandle("@Kim Lee!!", "x")).toBe("@kim_lee");
    expect(normalizeHandle("", "Al")).toBe("@al0");
    expect(normalizeHandle("a".repeat(40), "x")).toBe(`@${"a".repeat(20)}`);
  });

  it("folds accents and falls back while a candidate leaves no usable character", () => {
    expect(normalizeHandle("Jos\u00e9", "x")).toBe("@jose");
    expect(normalizeHandle("\u65e5\u672c", "Kim Lee")).toBe("@kim_lee");
    expect(normalizeHandle("@@@", "!!!", "member_7")).toBe("@member_7");
  });

  it("keeps requested indices once, cuts bios to 90 words and pads interests to three", () => {
    const { personas } = normalizePersonaBatch(
      { personas: [PERSONA, { ...PERSONA, name: "Duplicate" }, { ...PERSONA, index: 99 }] },
      { agents: [{ index: 3, fallbackInterests: ["rec-play", "doubles", "drills"] }] },
    );

    expect(personas).toHaveLength(1);
    expect(personas[0]?.bio.split(" ")).toHaveLength(90);
    expect(personas[0]?.interests).toEqual(["drills", "rec-play", "doubles"]);
  });

  it("pads to three with the segment's tags, then fixed fillers", () => {
    const { personas } = normalizePersonaBatch(
      { personas: [PERSONA] },
      { agents: [{ index: 3, fallbackInterests: ["rec-play"] }] },
    );

    expect(personas[0]?.interests).toEqual(["drills", "rec-play", "local news"]);
  });

  it("keeps four interests as written, without fillers", () => {
    const interests = ["drills", "doubles", "travel", "coaching"];

    const { personas } = normalizePersonaBatch(
      { personas: [{ ...PERSONA, interests }] },
      { agents: [{ index: 3, fallbackInterests: ["rec-play"] }] },
    );

    expect(personas[0]?.interests).toEqual(interests);
  });

  it("replaces names under two code points and handles without usable characters", () => {
    const { personas } = normalizePersonaBatch(
      {
        personas: [
          { ...PERSONA, name: "\u{1F600}" },
          { ...PERSONA, index: 4, name: "\u65e5\u672c\u8a9e", handle: "!!!" },
        ],
      },
      { agents: [3, 4].map((index) => ({ index, fallbackInterests: [] })) },
    );

    expect(personas.map((p) => [p.name, p.handle])).toEqual([
      ["Member 3", "@kim_lee"],
      ["\u65e5\u672c\u8a9e", "@member_4"],
    ]);
  });

  it("limits seed posts by platform and drops unknown refs", () => {
    const { posts } = normalizeSeedPostBatch(
      {
        posts: [
          { ref: 1, content: "word ".repeat(100), topics: ["Gear"], sentiment: 3 },
          { ref: 2, content: "Forum thread text", topics: [], sentiment: -0.2 },
          { ref: 7, content: "unknown", topics: [], sentiment: 0 },
        ],
      },
      {
        posts: [
          { ref: 1, platform: "feed" },
          { ref: 2, platform: "forum" },
        ],
      },
    );

    expect(posts.map((p) => p.ref)).toEqual([1, 2]);
    expect(Array.from(posts[0]?.content ?? "").length).toBeLessThanOrEqual(280);
    expect(posts[0]?.sentiment).toBe(1);
  });
});
