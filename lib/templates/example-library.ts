import { z } from "zod";

import type { LibrarySegmentId } from "@/lib/engine/schemas/scenario";
import {
  ActorOverlayEntrySchema,
  LibrarySegmentSchema,
  type ActorOverlayEntry,
  type LibrarySegment,
} from "@/lib/engine/schemas/templates";

import { deepFreeze } from "./freeze";

/**
 * Built-in segment library: pickleball buyers (ENGINE.md section 3.4). Values are researcher-chosen
 * starting points (R5). `share` is the default mix, Example 1's (plan decision); examples override it.
 */
const REGIONS = ["US-South", "US-West", "US-Midwest", "US-Northeast"];

const RAW_SEGMENT_LIBRARY = [
  {
    id: "NEW",
    name: "New / casual recreational",
    share: 0.1,
    description:
      "Plays socially a few times a month, still learning the basics and unsure what specs mean.",
    demographics: { ageRange: [25, 64], regions: REGIONS, incomeBand: "middle" },
    psychographics: ["social player", "learning the basics", "follows friends' advice"],
    platforms: { feed: 0.8, forum: 0.2 },
    baseline: { awareness: 0.3, sentiment: 0.1, intent: 0.12 },
    concerns: ["confusing specs", "price"],
    persuasionTriggers: ["friend advice", "starter bundles"],
    influencerShare: 0.05,
    priceSensitivity: 4,
    isSkeptic: false,
    interestTags: ["beginner", "rec-play", "value"],
  },
  {
    id: "REG",
    name: "Regular recreational",
    share: 0.2,
    description: "Plays weekly at a club or park, values a paddle that lasts and a fair price.",
    demographics: { ageRange: [30, 64], regions: REGIONS, incomeBand: "middle" },
    psychographics: ["weekly club player", "value-minded", "loyal once satisfied"],
    platforms: { feed: 0.7, forum: 0.4 },
    baseline: { awareness: 0.45, sentiment: 0.1, intent: 0.18 },
    concerns: ["value", "durability"],
    persuasionTriggers: ["club recommendations"],
    influencerShare: 0.1,
    priceSensitivity: 3,
    isSkeptic: false,
    interestTags: ["rec-play", "gear", "value"],
  },
  {
    id: "IMP",
    name: "Serious recreational improver",
    share: 0.25,
    description: "Drills and takes lessons to move up a level; studies reviews before buying gear.",
    demographics: { ageRange: [25, 60], regions: REGIONS, incomeBand: "upper_middle" },
    psychographics: ["improvement-driven", "reads reviews", "takes lessons"],
    platforms: { feed: 0.6, forum: 0.7 },
    baseline: { awareness: 0.55, sentiment: 0.15, intent: 0.22 },
    concerns: ["control and spin"],
    persuasionTriggers: ["reviewer data"],
    influencerShare: 0.15,
    priceSensitivity: 3,
    isSkeptic: false,
    interestTags: ["technique", "gear", "reviews"],
  },
  {
    id: "COMP",
    name: "Competitive / tournament",
    share: 0.18,
    description: "Plays sanctioned tournaments; equipment must be legal, and power limits matter.",
    demographics: { ageRange: [20, 55], regions: REGIONS, incomeBand: "upper_middle" },
    psychographics: ["tournament player", "rules-aware", "watches the pros"],
    platforms: { feed: 0.6, forum: 0.8 },
    baseline: { awareness: 0.65, sentiment: 0.05, intent: 0.22 },
    concerns: ["tournament legality", "power limits"],
    persuasionTriggers: ["pro usage", "approval status"],
    influencerShare: 0.25,
    priceSensitivity: 2,
    isSkeptic: false,
    interestTags: ["tournaments", "approval-rules", "gear"],
  },
  {
    id: "ENTH",
    name: "Gear enthusiast (2+ paddles a year)",
    share: 0.1,
    description:
      "Buys two or more paddles a year, tests new tech early and separates innovation from marketing.",
    demographics: { ageRange: [25, 60], regions: REGIONS, incomeBand: "high" },
    psychographics: ["early adopter", "tech-curious", "posts long reviews"],
    platforms: { feed: 0.7, forum: 0.9 },
    baseline: { awareness: 0.75, sentiment: 0.2, intent: 0.3 },
    concerns: ["real innovation vs marketing"],
    persuasionTriggers: ["lab tests", "early access"],
    influencerShare: 0.3,
    priceSensitivity: 1,
    isSkeptic: false,
    interestTags: ["gear", "reviews", "tech-specs"],
  },
  {
    id: "SENIOR",
    name: "Comfort-focused 55+",
    share: 0.07,
    description: "Plays for fitness and company; weight and arm comfort decide what they buy.",
    demographics: { ageRange: [55, 80], regions: REGIONS, incomeBand: "upper_middle" },
    psychographics: ["fitness and friends", "comfort first", "cautious buyer"],
    platforms: { feed: 0.5, forum: 0.4 },
    baseline: { awareness: 0.35, sentiment: 0.05, intent: 0.12 },
    concerns: ["weight", "arm comfort"],
    persuasionTriggers: ["comfort claims", "demo days"],
    influencerShare: 0.05,
    priceSensitivity: 3,
    isSkeptic: false,
    interestTags: ["comfort", "arm-health", "rec-play"],
  },
  {
    id: "VALUE",
    name: "Deal-seeking switcher",
    share: 0.07,
    description:
      "Switches brands for a better deal and calls out overpricing and early wear loudly.",
    demographics: { ageRange: [25, 60], regions: REGIONS, incomeBand: "lower_middle" },
    psychographics: ["deal hunter", "brand switcher", "vocal critic"],
    platforms: { feed: 0.7, forum: 0.6 },
    baseline: { awareness: 0.5, sentiment: -0.25, intent: 0.12 },
    concerns: ["overpricing", "grit wear"],
    persuasionTriggers: ["discounts", "warranty length"],
    influencerShare: 0.1,
    priceSensitivity: 5,
    isSkeptic: true,
    interestTags: ["deals", "value", "durability"],
  },
  {
    id: "GIFT",
    name: "Gift / big-box buyer",
    share: 0.03,
    description: "Buys a paddle as a gift at a big-box store and goes by brand familiarity.",
    demographics: { ageRange: [30, 65], regions: REGIONS, incomeBand: "middle" },
    psychographics: ["occasional buyer", "brand-familiar", "shops big-box retail"],
    platforms: { feed: 0.6, forum: 0.1 },
    baseline: { awareness: 0.2, sentiment: 0.05, intent: 0.08 },
    concerns: ["brand familiarity"],
    persuasionTriggers: ["retailer promotions"],
    influencerShare: 0.02,
    priceSensitivity: 4,
    isSkeptic: false,
    interestTags: ["gifts", "retail", "brands"],
  },
] satisfies readonly z.input<typeof LibrarySegmentSchema>[];

export const SEGMENT_LIBRARY: readonly LibrarySegment[] = deepFreeze(
  z.array(LibrarySegmentSchema).parse(RAW_SEGMENT_LIBRARY),
);

/** `scenarios.settings.libraryShares` default: percentages that sum to 100. */
export const DEFAULT_LIBRARY_SHARES: Readonly<Record<LibrarySegmentId, number>> = deepFreeze(
  Object.fromEntries(SEGMENT_LIBRARY.map((s) => [s.id, Math.round(s.share * 100)])) as Record<
    LibrarySegmentId,
    number
  >,
);

/** Named actors in the order they are taken (ENGINE.md section 3.4). */
const RAW_ACTOR_OVERLAY = [
  {
    key: "subject-official",
    name: "Brand official",
    role: "brand",
    description: "The subject brand's official account.",
  },
  {
    key: "reviewer-1",
    name: "Paddle reviewer",
    role: "reviewer",
    description: "A creator who reviews paddles with lab-style tests.",
  },
  {
    key: "competitor-1",
    name: "Competitor brand",
    role: "competitor",
    description: "A rival paddle brand's official account.",
  },
  {
    key: "media-1",
    name: "Courtside News",
    role: "media",
    description: "A sports news outlet covering the paddle market.",
  },
  {
    key: "forum-regular",
    name: "Forum regular",
    role: "forum_regular",
    description: "A long-time forum member with strong opinions.",
  },
  {
    key: "retailer",
    name: "Paddle retailer",
    role: "retailer",
    description: "A specialist store selling several brands.",
  },
  {
    key: "customer-service",
    name: "Brand customer service",
    role: "customer_service",
    description: "The subject brand's support account.",
  },
  {
    key: "governing-body",
    name: "Governing body",
    role: "governing_body",
    description: "The sport's rules and equipment authority.",
  },
  {
    key: "reviewer-2",
    name: "Second reviewer",
    role: "reviewer",
    description: "A second gear reviewer with a different style.",
  },
  {
    key: "competitor-2",
    name: "Second competitor",
    role: "competitor",
    description: "A second rival brand's account.",
  },
  {
    key: "athlete",
    name: "Pro athlete",
    role: "athlete",
    description: "A touring pro with a large following.",
  },
  {
    key: "media-2",
    name: "Second media outlet",
    role: "media",
    description: "A second outlet covering the sport.",
  },
] satisfies readonly z.input<typeof ActorOverlayEntrySchema>[];

export const ACTOR_OVERLAY: readonly ActorOverlayEntry[] = deepFreeze(
  z.array(ActorOverlayEntrySchema).parse(RAW_ACTOR_OVERLAY),
);

/** Number of named actors for a world of `agents` agents: clamp(round(0.04 N), 4, 12). */
export function actorOverlayCount(agents: number): number {
  return Math.min(12, Math.max(4, Math.round(0.04 * agents)));
}
