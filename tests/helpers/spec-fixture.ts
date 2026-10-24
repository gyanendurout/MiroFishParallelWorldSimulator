// tests/helpers/spec-fixture.ts — a valid domain spec (library-like, ENGINE §3.4) plus its wire form
import type {
  Community,
  NamedActor,
  PopulationSpec,
  PopulationSpecLLM,
  Segment,
} from "@/lib/engine/schemas";

export const REGIONS = ["US-South", "US-West", "US-Midwest", "US-Northeast"];
type Row = readonly [
  string,
  string,
  number,
  readonly [number, number],
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  boolean,
  readonly string[],
];
const ROWS: readonly Row[] = [
  [
    "NEW",
    "New / casual recreational",
    0.1,
    [25, 64],
    0.8,
    0.2,
    0.3,
    0.1,
    0.12,
    4,
    0.05,
    false,
    ["beginner", "rec-play", "value"],
  ],
  [
    "REG",
    "Regular recreational",
    0.2,
    [30, 64],
    0.7,
    0.4,
    0.45,
    0.1,
    0.18,
    3,
    0.1,
    false,
    ["rec-play", "gear", "value"],
  ],
  [
    "IMP",
    "Serious recreational improver",
    0.25,
    [25, 60],
    0.6,
    0.7,
    0.55,
    0.15,
    0.22,
    3,
    0.15,
    false,
    ["technique", "gear", "reviews"],
  ],
  [
    "COMP",
    "Competitive / tournament",
    0.18,
    [20, 55],
    0.6,
    0.8,
    0.65,
    0.05,
    0.22,
    2,
    0.25,
    false,
    ["tournaments", "approval-rules", "gear"],
  ],
  [
    "ENTH",
    "Gear enthusiast",
    0.1,
    [25, 60],
    0.7,
    0.9,
    0.75,
    0.2,
    0.3,
    1,
    0.3,
    false,
    ["gear", "reviews", "tech-specs"],
  ],
  [
    "SENIOR",
    "Comfort-focused 55+",
    0.07,
    [55, 80],
    0.5,
    0.4,
    0.35,
    0.05,
    0.12,
    3,
    0.05,
    false,
    ["comfort", "arm-health", "rec-play"],
  ],
  [
    "VALUE",
    "Deal-seeking switcher",
    0.07,
    [25, 60],
    0.7,
    0.6,
    0.5,
    -0.25,
    0.12,
    5,
    0.1,
    true,
    ["deals", "value", "durability"],
  ],
  [
    "GIFT",
    "Gift / big-box buyer",
    0.03,
    [30, 65],
    0.6,
    0.1,
    0.2,
    0.05,
    0.08,
    4,
    0.02,
    false,
    ["gifts", "retail", "brands"],
  ],
];

export function testSegments(): Segment[] {
  return ROWS.map(
    ([
      id,
      name,
      share,
      ageRange,
      feed,
      forum,
      awareness,
      sentiment,
      intent,
      priceSensitivity,
      influencerShare,
      isSkeptic,
      tags,
    ]) => ({
      id,
      name,
      share,
      description: `${name} players in the simulated pickleball market.`,
      demographics: {
        ageRange: [ageRange[0], ageRange[1]],
        regions: [...REGIONS],
        incomeBand: "middle",
      },
      psychographics: ["practical", "social"],
      platforms: { feed, forum },
      baseline: { awareness, sentiment, intent },
      concerns: ["price versus value"],
      persuasionTriggers: ["friend recommendations"],
      influencerShare,
      priceSensitivity,
      isSkeptic,
      interestTags: [...tags],
    }),
  );
}

export function testCommunities(): Community[] {
  const all = Object.fromEntries(ROWS.map((r) => [r[0], 0.5]));
  return [
    {
      slug: "general-chat",
      name: "General chat",
      description: "Everyday talk",
      topicTags: ["rec-play", "beginner"],
      segmentAffinity: all,
    },
    {
      slug: "gear-talk",
      name: "Gear talk",
      description: "Paddles and specs",
      topicTags: ["gear", "reviews", "tech-specs"],
      segmentAffinity: { IMP: 0.8, ENTH: 0.9, COMP: 0.6, REG: 0.4 },
    },
    {
      slug: "deals",
      name: "Deals",
      description: "Discounts and value",
      topicTags: ["deals", "value"],
      segmentAffinity: { VALUE: 0.9, NEW: 0.4, GIFT: 0.5 },
    },
  ];
}

export function testActors(): NamedActor[] {
  return [
    {
      key: "subject-official",
      name: "Kestrel Apex Foam Official",
      role: "brand",
      description: "The brand account",
      stance: 0.6,
      platforms: { feed: 0.9, forum: 0.4 },
      followerShare: 0.35,
    },
    {
      key: "court-reviews",
      name: "Court Reviews",
      role: "reviewer",
      description: "A gear reviewer",
      stance: 0.1,
      platforms: { feed: 0.8, forum: 0.8 },
      followerShare: 0.3,
    },
    {
      key: "leader-flagship",
      name: "Leader Flagship",
      role: "competitor",
      description: "A market-leading $300 flagship",
      stance: -0.2,
      platforms: { feed: 0.9, forum: 0.2 },
      followerShare: 0.2,
    },
    {
      key: "courtside-news",
      name: "Courtside News",
      role: "media",
      description: "Sports media",
      stance: 0,
      platforms: { feed: 0.9, forum: 0.5 },
      followerShare: 0.25,
    },
  ];
}

export const TEST_BRIEF = Array.from(
  { length: 20 },
  (_, i) =>
    `Fact ${i + 1}: the paddle market keeps growing and players compare price, feel and durability.`,
).join(" ");

export function testSpec(overrides: Partial<PopulationSpec> = {}): PopulationSpec {
  return {
    worldBrief: TEST_BRIEF,
    subject: {
      name: "Kestrel Apex Foam",
      kind: "product",
      aliases: ["Apex Foam"],
      isPublic: false,
    },
    competitors: ["Leader Flagship", "Value Challenger"],
    segments: testSegments(),
    namedActors: testActors(),
    communities: testCommunities(),
    worldVariables: { price: 249 },
    ...overrides,
  };
}

export function toWireSegment(s: Segment): PopulationSpecLLM["segments"][number] {
  return {
    ...s,
    demographics: {
      ...s.demographics,
      ageRange: { min: s.demographics.ageRange[0], max: s.demographics.ageRange[1] },
    },
  };
}

export function rawSpec(overrides: Partial<PopulationSpecLLM> = {}): PopulationSpecLLM {
  const spec = testSpec();
  return {
    worldBrief: spec.worldBrief,
    subject: spec.subject,
    competitors: spec.competitors,
    segments: spec.segments.map(toWireSegment),
    namedActors: spec.namedActors,
    communities: spec.communities.map((c) => ({
      ...c,
      segmentAffinity: Object.entries(c.segmentAffinity).map(([segmentId, weight]) => ({
        segmentId,
        weight,
      })),
    })),
    worldVariables: [{ key: "price", value: "249" }],
    ...overrides,
  };
}
