import type { PersonaBatchLLM, SeedPostBatchLLM } from "@/lib/engine/schemas/agent";
import type { ActorRole } from "@/lib/engine/schemas/enums";
import type { PopulationSpecLLM } from "@/lib/engine/schemas/population";
import type { Rng } from "@/lib/utils/rng";

import type { PersonaBatchMock, PopulationSpecMock, SeedPostsMock } from "../contexts";
import { FIRST_NAMES, LAST_NAMES, OFF_SUBJECT_LINES, fill } from "../phrases";

type SegmentLLM = PopulationSpecLLM["segments"][number];

/** The five template segments used when the scenario has no library or user segments. */
const TEMPLATE_SEGMENTS = [
  {
    id: "EARLY",
    name: "Early adopters",
    share: 0.15,
    sentiment: 0.25,
    intent: 0.3,
    awareness: 0.5,
    skeptic: false,
    tags: ["gear", "reviews"],
  },
  {
    id: "MAIN",
    name: "Mainstream",
    share: 0.35,
    sentiment: 0.05,
    intent: 0.15,
    awareness: 0.35,
    skeptic: false,
    tags: ["rec-play", "value"],
  },
  {
    id: "VALUE",
    name: "Value seekers",
    share: 0.2,
    sentiment: -0.25,
    intent: 0.1,
    awareness: 0.4,
    skeptic: true,
    tags: ["deals", "value"],
  },
  {
    id: "LOYAL",
    name: "Loyalists",
    share: 0.15,
    sentiment: 0.15,
    intent: 0.25,
    awareness: 0.55,
    skeptic: false,
    tags: ["brands", "gear"],
  },
  {
    id: "CASUAL",
    name: "Casual",
    share: 0.15,
    sentiment: 0,
    intent: 0.08,
    awareness: 0.2,
    skeptic: false,
    tags: ["rec-play", "beginner"],
  },
] as const;

const FOLLOWER_SHARE: Readonly<Record<ActorRole, number>> = {
  athlete: 0.4,
  brand: 0.35,
  reviewer: 0.3,
  media: 0.25,
  competitor: 0.2,
  governing_body: 0.2,
  forum_regular: 0.1,
  retailer: 0.1,
  customer_service: 0.05,
};
const STANCE: Partial<Record<ActorRole, number>> = { brand: 0.6, competitor: -0.2 };

function segment(
  id: string,
  name: string,
  share: number,
  description: string,
  base: {
    sentiment: number;
    intent: number;
    awareness: number;
    skeptic: boolean;
    tags: readonly string[];
  },
): SegmentLLM {
  return {
    id,
    name,
    share,
    description,
    demographics: {
      ageRange: { min: 25, max: 60 },
      regions: ["US-South", "US-West", "US-Midwest", "US-Northeast"],
      incomeBand: "middle",
    },
    psychographics: [`${name} habits`, "compares options before buying"],
    platforms: { feed: 0.7, forum: 0.5 },
    baseline: { awareness: base.awareness, sentiment: base.sentiment, intent: base.intent },
    concerns: ["price", "durability"],
    persuasionTriggers: ["reviews", "recommendations"],
    influencerShare: 0.1,
    priceSensitivity: base.skeptic ? 5 : 3,
    isSkeptic: base.skeptic,
    interestTags: [...base.tags],
  };
}

function segmentsFor(ctx: PopulationSpecMock): SegmentLLM[] {
  if (ctx.fixedSegments && ctx.fixedSegments.length > 0) {
    return ctx.fixedSegments.map((f, i) =>
      segment(f.id ?? `SEG_${i + 1}`, f.name, f.share, f.description, {
        sentiment: 0.05,
        intent: 0.15,
        awareness: 0.35,
        skeptic: false,
        tags: ["general", "value"],
      }),
    );
  }
  return TEMPLATE_SEGMENTS.map((s) =>
    segment(s.id, s.name, s.share, `${s.name} in this market, described by the template.`, s),
  );
}

/** ENGINE.md section 19 `population_spec`. */
export function mockPopulationSpec(ctx: PopulationSpecMock): PopulationSpecLLM {
  const brands = ctx.entities
    .filter((e) => e.type === "brand" || e.type === "product")
    .toSorted((a, b) => b.salience - a.salience);
  const subject = ctx.subjectHint ?? brands[0]?.name ?? "the subject";
  const others = brands
    .filter((b) => b.name !== subject)
    .slice(0, 2)
    .map((b) => b.name);
  const words = ctx.facts.join(" ").split(/\s+/).filter(Boolean).slice(0, 200);
  return {
    worldBrief:
      words.length > 0
        ? words.join(" ")
        : `A community of buyers discusses ${subject} and its alternatives.`,
    subject: { name: subject, kind: "product", aliases: [], isPublic: ctx.isPublic },
    competitors: others.length > 0 ? others : ["Competitor A", "Competitor B"],
    segments: segmentsFor(ctx),
    namedActors: ctx.actors.map((a) => ({
      key: a.key,
      name: a.name,
      role: a.role,
      description: `${a.name} (${a.role.replace("_", " ")}).`,
      stance: STANCE[a.role] ?? 0,
      platforms: { feed: 0.8, forum: 0.4 },
      followerShare: FOLLOWER_SHARE[a.role],
    })),
    communities: ctx.communities.map((c) => ({
      slug: c.slug,
      name: c.name,
      description: c.description,
      topicTags: [...c.topicTags],
      segmentAffinity: Object.entries(c.segmentAffinity).map(([segmentId, weight]) => ({
        segmentId,
        weight,
      })),
    })),
    worldVariables: Object.entries(ctx.worldVariables).map(([key, value]) => ({
      key,
      value: String(value),
    })),
  };
}

/** ENGINE.md section 19 `persona_batch`: names from the lists, voice from OCEAN, text from templates. */
export function mockPersonaBatch(ctx: PersonaBatchMock, rng: Rng): PersonaBatchLLM {
  return {
    personas: ctx.agents.map((a) => {
      const first = rng.pick(FIRST_NAMES);
      const last = rng.pick(LAST_NAMES);
      const number = rng.int(10, 99);
      const feeling =
        a.baselineSentiment > 0.1
          ? "interested in"
          : a.baselineSentiment < -0.1
            ? "skeptical about"
            : "undecided about";
      return {
        index: a.index,
        echo: { age: a.age, segmentId: a.segmentId },
        name: `${first} ${last}`,
        handle: `${first.toLowerCase()}${number}`,
        bio: `${first} ${last} is a ${a.age}-year-old player from ${a.region} in the ${a.segmentName} group. ${a.segmentDescription} ${first} spends free time on ${a.interests.slice(0, 2).join(" and ") || "the game"} and asks friends before buying gear.`,
        voice: {
          tone: a.agreeableness < 0.4 ? "blunt" : "friendly",
          verbosity: a.extraversion > 0.6 ? "chatty" : a.extraversion < 0.4 ? "terse" : "medium",
          emoji: a.extraversion > 0.75 ? "frequent" : "rare",
          slang: [],
        },
        interests: [...a.interests],
        changeMyMind: "Hands-on reviews from players like me.",
        stanceText: a.aware
          ? `Currently ${feeling} ${ctx.subjectName}.`
          : `Has not heard about ${ctx.subjectName} yet.`,
      };
    }),
  };
}

/** ENGINE.md section 19 `seed_posts`: community-topic chatter, never about the subject unless public. */
export function mockSeedPosts(ctx: SeedPostsMock, rng: Rng): SeedPostBatchLLM {
  return {
    posts: ctx.posts.map((p) => {
      const topic = p.topics[0] ?? "the game";
      const aboutSubject = ctx.subjectIsPublic && rng.next() < 0.3;
      const line = fill(rng.pick(OFF_SUBJECT_LINES), { topic });
      return {
        ref: p.ref,
        content: aboutSubject ? `${line} Also curious about ${ctx.subjectName}.` : line,
        topics: p.topics.slice(0, 2),
        sentiment: Math.max(-1, Math.min(1, rng.normal(0.1, 0.3))),
      };
    }),
  };
}
