import { z } from "zod";

import {
  SegmentIdSchema,
  SignedUnitSchema,
  SlugSchema,
  UnitSchema,
  WorldVarsLLMSchema,
  WorldVarsSchema,
} from "./common";
import { ActorRoleEnum, IncomeBandEnum, SubjectKindEnum } from "./enums";
import {
  NormalizationError,
  clamp,
  clamp01,
  clampSigned,
  cleanText,
  codePointLength,
  countWords,
  cutToSentence,
  looseKey,
  padToCodePoints,
  parseWorldVars,
  roundTo,
  slugList,
  slugify,
  textList,
  truncate,
  uniqueBy,
} from "./normalize";

/* ---- domain (ENGINE.md section 3.1) ---- */
const PlatformWeightsSchema = z.object({ feed: UnitSchema, forum: UnitSchema });
const Phrase = z.string().min(1).max(80);

export const SegmentSchema = z.object({
  id: SegmentIdSchema,
  name: z.string().min(2).max(40),
  share: z.number().min(0.02).max(0.6),
  description: z.string().min(20).max(300),
  demographics: z.object({
    ageRange: z.tuple([z.int().min(16).max(90), z.int().min(16).max(90)]),
    regions: z.array(z.string().min(1).max(40)).min(1).max(6),
    incomeBand: IncomeBandEnum,
  }),
  psychographics: z.array(Phrase).min(2).max(6),
  platforms: PlatformWeightsSchema,
  baseline: z.object({ awareness: UnitSchema, sentiment: SignedUnitSchema, intent: UnitSchema }),
  concerns: z.array(Phrase).min(1).max(6),
  persuasionTriggers: z.array(Phrase).min(1).max(6),
  influencerShare: z.number().min(0).max(0.4),
  priceSensitivity: z.int().min(1).max(5),
  isSkeptic: z.boolean(),
  interestTags: z.array(SlugSchema).min(2).max(8),
});
export type Segment = z.infer<typeof SegmentSchema>;

export const NamedActorSchema = z.object({
  key: SlugSchema,
  name: z.string().min(2).max(60),
  role: ActorRoleEnum,
  description: z.string().max(200),
  stance: SignedUnitSchema,
  platforms: PlatformWeightsSchema,
  followerShare: z.number().min(0).max(0.8),
});
export type NamedActor = z.infer<typeof NamedActorSchema>;

export const CommunitySchema = z.object({
  slug: SlugSchema,
  name: z.string().min(1).max(40),
  description: z.string().max(200),
  topicTags: z.array(SlugSchema).min(1).max(6),
  segmentAffinity: z.record(z.string(), UnitSchema),
});
export type Community = z.infer<typeof CommunitySchema>;

const SHARE_TOLERANCE = 0.001;
export const PopulationSpecSchema = z
  .object({
    worldBrief: z.string().min(1).max(3000),
    subject: z.object({
      name: z.string().min(1).max(80),
      kind: SubjectKindEnum,
      aliases: z.array(Phrase).max(6),
      isPublic: z.boolean(),
    }),
    competitors: z.array(Phrase).max(8),
    segments: z.array(SegmentSchema).min(4).max(8),
    namedActors: z.array(NamedActorSchema).max(12),
    communities: z.array(CommunitySchema).min(3).max(6),
    worldVariables: WorldVarsSchema,
  })
  .refine((s) => Math.abs(s.segments.reduce((sum, x) => sum + x.share, 0) - 1) <= SHARE_TOLERANCE, {
    message: "segment shares must sum to 1",
    path: ["segments"],
  })
  .refine((s) => new Set(s.segments.map((x) => x.id)).size === s.segments.length, {
    message: "segment ids must be unique",
    path: ["segments"],
  });
export type PopulationSpec = z.infer<typeof PopulationSpecSchema>;

/* ---- wire (no bounds, no records; ENGINE.md section 0.3) ---- */
const PlatformWeightsLLMSchema = z.object({ feed: z.number(), forum: z.number() });
const SegmentLLMSchema = z.object({
  id: z.string().describe("short UPPER_CASE id such as VALUE"),
  name: z.string(),
  share: z.number().describe("fraction of the population, 0.02 to 0.6"),
  description: z.string(),
  demographics: z.object({
    ageRange: z.object({ min: z.number(), max: z.number() }),
    regions: z.array(z.string()),
    incomeBand: IncomeBandEnum,
  }),
  psychographics: z.array(z.string()),
  platforms: PlatformWeightsLLMSchema,
  baseline: z.object({
    awareness: z.number().describe("0 to 1"),
    sentiment: z.number().describe("-1 to 1"),
    intent: z.number().describe("0 to 1"),
  }),
  concerns: z.array(z.string()),
  persuasionTriggers: z.array(z.string()),
  influencerShare: z.number().describe("0 to 0.4"),
  priceSensitivity: z.number().describe("integer 1 (insensitive) to 5 (very sensitive)"),
  isSkeptic: z.boolean(),
  interestTags: z.array(z.string()),
});
const NamedActorLLMSchema = z.object({
  key: z.string(),
  name: z.string(),
  role: ActorRoleEnum,
  description: z.string(),
  stance: z.number().describe("-1 to 1"),
  platforms: PlatformWeightsLLMSchema,
  followerShare: z.number().describe("0 to 0.8"),
});
const CommunityLLMSchema = z.object({
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  topicTags: z.array(z.string()),
  segmentAffinity: z.array(
    z.object({ segmentId: z.string(), weight: z.number().describe("0 to 1") }),
  ),
});
export const PopulationSpecLLMSchema = z.object({
  worldBrief: z.string().describe("150 to 300 words"),
  subject: z.object({
    name: z.string(),
    kind: SubjectKindEnum,
    aliases: z.array(z.string()),
    isPublic: z.boolean(),
  }),
  competitors: z.array(z.string()),
  segments: z.array(SegmentLLMSchema),
  namedActors: z.array(NamedActorLLMSchema),
  communities: z.array(CommunityLLMSchema),
  worldVariables: WorldVarsLLMSchema,
});
export type PopulationSpecLLM = z.infer<typeof PopulationSpecLLMSchema>;
type SegmentLLM = z.infer<typeof SegmentLLMSchema>;

/* ---- bridge (ENGINE.md section 3.2) ---- */
export type SegmentSource = "seeds" | "library" | "user";
export type FixedSegment = Partial<Segment> & Pick<Segment, "name" | "share" | "description">;
export interface PopulationSpecContext {
  readonly source: SegmentSource;
  /** library: complete segments; user: name, share (fraction) and description to restore. */
  readonly fixedSegments?: readonly FixedSegment[];
  /** Template default communities, used when the model wrote fewer than three. */
  readonly defaultCommunities: readonly Community[];
}
export const NormalizedPopulationSpecSchema = z.object({
  spec: PopulationSpecSchema,
  repairs: z.array(z.string()),
});
export type NormalizedPopulationSpec = z.infer<typeof NormalizedPopulationSpecSchema>;

export const SHARE_MIN = 0.02;
export const SHARE_MAX = 0.6;
export const SKEPTIC_MIN_SHARE = 0.1;
export const SKEPTIC_SENTIMENT = -0.25;
const SKEPTIC_THRESHOLD = -0.15;

const padTo = (items: string[], min: number, filler: (i: number) => string): string[] =>
  items.length >= min
    ? items
    : [...items, ...Array.from({ length: min - items.length }, (_, i) => filler(i))];

function platformWeights(raw: { feed: number; forum: number }): { feed: number; forum: number } {
  const feed = clamp01(raw.feed);
  const forum = clamp01(raw.forum);
  return feed + forum < 0.2 ? { feed: 0.5, forum } : { feed, forum };
}

function segmentId(raw: string, name: string): string {
  const base = (raw || name)
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const lettered = /^[A-Z]/.test(base) ? base : `S${base}`;
  return lettered.padEnd(2, "X").slice(0, 12);
}

function normalizeSegmentRaw(raw: SegmentLLM): Segment {
  const name = padToCodePoints(truncate(cleanText(raw.name), 40), 2, ".");
  const description = truncate(cleanText(raw.description), 300);
  const ages = [raw.demographics.ageRange.min, raw.demographics.ageRange.max].map((age) =>
    Math.round(clamp(age, 16, 90)),
  );
  const [low = 16, high = 90] = ages.toSorted((a, b) => a - b);
  return {
    id: segmentId(cleanText(raw.id), name),
    name,
    share: raw.share,
    description:
      codePointLength(description) >= 20
        ? description
        : truncate(`${name}: ${description} (simulated segment).`, 300),
    demographics: {
      ageRange: [low, high],
      regions: padTo(textList(raw.demographics.regions, 6, 40), 1, () => "US"),
      incomeBand: raw.demographics.incomeBand,
    },
    psychographics: padTo(textList(raw.psychographics, 6, 80), 2, (i) => `${name} trait ${i + 1}`),
    platforms: platformWeights(raw.platforms),
    baseline: {
      awareness: clamp01(raw.baseline.awareness),
      sentiment: clampSigned(raw.baseline.sentiment),
      intent: clamp01(raw.baseline.intent),
    },
    concerns: padTo(textList(raw.concerns, 6, 80), 1, () => "price"),
    persuasionTriggers: padTo(textList(raw.persuasionTriggers, 6, 80), 1, () => "recommendations"),
    influencerShare: clamp(raw.influencerShare, 0, 0.4),
    priceSensitivity: Math.round(clamp(raw.priceSensitivity, 1, 5)),
    isSkeptic: raw.isSkeptic,
    interestTags: padTo(slugList(raw.interestTags, 8), 2, (i) =>
      i === 0 ? slugify(name) || "general" : "general",
    ),
  };
}

/** De-duplicates ids with _2, _3 suffixes (ids stay at most 12 characters). */
function uniqueIds<T extends { id: string }>(segments: readonly T[]): T[] {
  const used = new Set<string>();
  return segments.map((segment) => {
    let id = segment.id;
    for (let n = 2; used.has(id); n += 1) id = `${segment.id.slice(0, 12 - `_${n}`.length)}_${n}`;
    used.add(id);
    return { ...segment, id };
  });
}

/** Neutral values for the fields a user segment leaves to the model, used when the model skipped it. */
const SOURCE_SEGMENT_DEFAULTS: Pick<
  Segment,
  | "demographics"
  | "platforms"
  | "baseline"
  | "concerns"
  | "persuasionTriggers"
  | "influencerShare"
  | "priceSensitivity"
  | "isSkeptic"
> = {
  demographics: { ageRange: [18, 75], regions: ["US"], incomeBand: "middle" },
  platforms: { feed: 0.5, forum: 0.5 },
  baseline: { awareness: 0.3, sentiment: 0, intent: 0.2 },
  concerns: ["price"],
  persuasionTriggers: ["recommendations"],
  influencerShare: 0.1,
  priceSensitivity: 3,
  isSkeptic: false,
};

/** A fixed segment completed from its own fields (a library segment has them all). */
function segmentFromSource(f: FixedSegment, id: string): Segment {
  return {
    ...SOURCE_SEGMENT_DEFAULTS,
    psychographics: [`${f.name} trait 1`, `${f.name} trait 2`],
    interestTags: [slugify(f.name) || "general", "general"],
    ...f,
    id,
  };
}

interface NormalizedSegments {
  readonly segments: Segment[];
  /** Fixed segments the model did not complete (repair `segment_filled_from_source`). */
  readonly filledFromSource: number;
}

/** Per fixed segment, the index of the first unclaimed model segment with the same name. */
function matchByName(
  model: readonly Segment[],
  fixed: readonly FixedSegment[],
): (number | undefined)[] {
  const claimed = new Set<number>();
  return fixed.map((f) => {
    const key = looseKey(f.name);
    const index = model.findIndex((m, i) => !claimed.has(i) && looseKey(m.name) === key);
    if (index < 0) return undefined;
    claimed.add(index);
    return index;
  });
}

/**
 * Per fixed segment, the model segment it completes: the one with its name, else the one at its
 * position unless another fixed segment claimed that one by name (never shared).
 */
function matchModelSegments(
  model: readonly Segment[],
  fixed: readonly FixedSegment[],
): (Segment | undefined)[] {
  const byName = matchByName(model, fixed);
  const named = new Set(byName.filter((index): index is number => index !== undefined));
  return byName.map((index, position) => {
    if (index !== undefined) return model[index];
    return named.has(position) ? undefined : model[position];
  });
}

/**
 * Library and user segments win over the model's: each takes the model segment of the same name
 * (else the unclaimed one at its position) and restores its own values; with neither, it is
 * completed from its own fields instead of copying another segment.
 */
function applyFixedSegments(
  model: readonly Segment[],
  fixed: readonly FixedSegment[],
): NormalizedSegments {
  const matches = matchModelSegments(model, fixed);
  const results = fixed.map((f, index) => {
    const id = f.id ?? segmentId("", f.name);
    const match = matches[index];
    return match
      ? { segment: { ...match, ...f, id }, filled: false }
      : { segment: segmentFromSource(f, id), filled: true };
  });
  return {
    segments: results.map((r) => r.segment),
    filledFromSource: results.filter((r) => r.filled).length,
  };
}

function roundShares(values: readonly number[], lo: number, hi: number): number[] {
  const rounded = values.map((v) => roundTo(v, 3));
  const residual = roundTo(1 - rounded.reduce((sum, v) => sum + v, 0), 3);
  if (residual === 0) return rounded;
  const byShare = rounded
    .map((v, i) => [v, i] as const)
    .toSorted((a, b) => b[0] - a[0] || a[1] - b[1]);
  const target = byShare.find(([v]) => v + residual >= lo && v + residual <= hi)?.[1] ?? 0;
  return rounded.map((v, i) => (i === target ? roundTo(v + residual, 3) : v));
}

/**
 * Projects shares onto [lo, hi] with sum 1 (iterative capping: fix the violators at their bound,
 * rescale the rest), rounds to 3 decimals and puts the rounding residual on the largest share.
 */
export function projectShares(values: readonly number[], lo = SHARE_MIN, hi = SHARE_MAX): number[] {
  const base = values.map((v) => (Number.isFinite(v) && v > 0 ? v : lo));
  let fixed: readonly (number | null)[] = base.map(() => null);
  for (let pass = 0; pass <= base.length; pass += 1) {
    const free = base.flatMap((_, i) => (fixed[i] === null ? [i] : []));
    const fixedSum = fixed.reduce<number>((sum, v) => sum + (v ?? 0), 0);
    const freeSum = free.reduce((sum, i) => sum + (base[i] ?? 0), 0);
    const scaled = base.map((v, i) => fixed[i] ?? (v * (1 - fixedSum)) / freeSum);
    const over = free.filter((i) => (scaled[i] ?? 0) > hi);
    const under = free.filter((i) => (scaled[i] ?? 0) < lo);
    if (over.length === 0 && under.length === 0) return roundShares(scaled, lo, hi);
    const [violators, bound] = over.length > 0 ? [over, hi] : [under, lo];
    fixed = fixed.map((v, i) => (violators.includes(i) ? bound : v));
  }
  return roundShares(
    fixed.map((v) => v ?? lo),
    lo,
    hi,
  );
}

const isSkeptical = (s: Pick<Segment, "isSkeptic" | "baseline">): boolean =>
  s.isSkeptic || s.baseline.sentiment <= SKEPTIC_THRESHOLD;

/** Rule 5: at least one skeptical segment; only the seeds source may move shares and baselines. */
function ensureSkeptic(segments: readonly Segment[], source: SegmentSource): Segment[] {
  if (segments.some(isSkeptical)) return [...segments];
  const target = segments
    .map((s, i) => [s, i] as const)
    .toSorted(
      ([a, ai], [b, bi]) =>
        a.baseline.sentiment - b.baseline.sentiment ||
        a.baseline.intent - b.baseline.intent ||
        ai - bi,
    )[0]?.[1];
  if (source !== "seeds")
    return segments.map((s, i) => (i === target ? { ...s, isSkeptic: true } : s));
  const need = Math.max(0, roundTo(SKEPTIC_MIN_SHARE - (segments[target ?? 0]?.share ?? 0), 3));
  const donor = segments
    .map((s, i) => [s.share, i] as const)
    .filter(([, i]) => i !== target)
    .toSorted((a, b) => b[0] - a[0] || a[1] - b[1])[0]?.[1];
  return segments.map((s, i) => {
    if (i === donor) return { ...s, share: roundTo(s.share - need, 3) };
    if (i !== target) return s;
    const sentiment = Math.min(s.baseline.sentiment, SKEPTIC_SENTIMENT);
    return {
      ...s,
      isSkeptic: true,
      share: roundTo(s.share + need, 3),
      baseline: { ...s.baseline, sentiment },
    };
  });
}

const awarenessCap = (isPublic: boolean): number => (isPublic ? 0.95 : 0.6);

function capAwareness(segments: readonly Segment[], isPublic: boolean): Segment[] {
  const cap = awarenessCap(isPublic);
  return segments.map((s) => ({
    ...s,
    baseline: { ...s.baseline, awareness: Math.min(s.baseline.awareness, cap) },
  }));
}

function normalizeSegments(
  raw: readonly SegmentLLM[],
  ctx: PopulationSpecContext,
): NormalizedSegments {
  const model = uniqueIds(raw.map(normalizeSegmentRaw));
  if (ctx.fixedSegments && ctx.fixedSegments.length > 0) {
    const fixed = applyFixedSegments(model, ctx.fixedSegments);
    return { ...fixed, segments: uniqueIds(fixed.segments) };
  }
  if (model.length < 4) {
    throw new NormalizationError([`at least 4 segments are required, got ${model.length}`]);
  }
  const largest = model
    .map((s, i) => [s, i] as const)
    .toSorted((a, b) => b[0].share - a[0].share || a[1] - b[1])
    .slice(0, 8)
    .toSorted((a, b) => a[1] - b[1])
    .map(([s]) => s);
  const shares = projectShares(largest.map((s) => s.share));
  const segments = largest.map((s, i) => ({ ...s, share: shares[i] ?? SHARE_MIN }));
  return { segments, filledFromSource: 0 };
}

type CommunityLLM = z.infer<typeof CommunityLLMSchema>;

function normalizeCommunity(raw: CommunityLLM, segmentIds: ReadonlySet<string>): Community {
  const slug = slugify(raw.slug) || slugify(raw.name) || "general-chat";
  // Affinity refs name segments the way the model wrote their ids: map them the same way.
  const affinity = raw.segmentAffinity
    .flatMap((a) => {
      const ref = cleanText(a.segmentId);
      return ref === "" ? [] : [[segmentId(ref, ""), clamp01(a.weight)] as const];
    })
    .filter(([id]) => segmentIds.has(id));
  return {
    slug,
    name: truncate(cleanText(raw.name), 40) || slug,
    description: truncate(cleanText(raw.description), 200),
    topicTags: padTo(slugList(raw.topicTags, 6), 1, () => slug),
    segmentAffinity: Object.fromEntries(affinity),
  };
}

/** Rule 8: 3-6 communities (template defaults fill the gap) and affinity >= 0.3 for every segment. */
function normalizeCommunities(
  raw: readonly CommunityLLM[],
  segments: readonly Segment[],
  defaults: readonly Community[],
): Community[] {
  const ids = new Set(segments.map((s) => s.id));
  const own = uniqueBy(
    raw.map((c) => normalizeCommunity(c, ids)),
    (c) => c.slug,
  ).slice(0, 6);
  const extra = defaults
    .filter((d) => !own.some((c) => c.slug === d.slug))
    .slice(0, Math.max(0, 3 - own.length));
  return segments.reduce<Community[]>(
    (list, segment) => {
      const weight = (c: Community | undefined): number => c?.segmentAffinity[segment.id] ?? 0;
      if (list.some((c) => weight(c) >= 0.3)) return list;
      const best = list.reduce((top, c, i) => (weight(c) > weight(list[top]) ? i : top), 0);
      return list.map((c, i) =>
        i === best ? { ...c, segmentAffinity: { ...c.segmentAffinity, [segment.id]: 0.3 } } : c,
      );
    },
    [...own, ...extra],
  );
}

type NamedActorLLM = z.infer<typeof NamedActorLLMSchema>;

/** Rule 9: at most 12 actors, and a brand actor so brand events always have an author. */
function normalizeActors(raw: readonly NamedActorLLM[], subjectName: string): NamedActor[] {
  const actors = uniqueBy(
    raw.map((a) => ({
      key: slugify(a.key) || slugify(a.name) || "actor",
      name: padToCodePoints(truncate(cleanText(a.name), 60), 2, "."),
      role: a.role,
      description: truncate(cleanText(a.description), 200),
      stance: clampSigned(a.stance),
      platforms: platformWeights(a.platforms),
      followerShare: clamp(a.followerShare, 0, 0.8),
    })),
    (a) => a.key,
  ).slice(0, 12);
  if (actors.some((a) => a.role === "brand")) return actors;
  const brand: NamedActor = {
    key: "subject-official",
    name: truncate(`${subjectName} Official`, 60),
    role: "brand",
    description: truncate(`Official account of ${subjectName}.`, 200),
    stance: 0.6,
    platforms: { feed: 0.9, forum: 0.4 },
    followerShare: 0.35,
  };
  return [...actors.slice(0, 11), brand];
}

/** Human-readable list of what normalisation changed (logged as `spec.repaired`). */
function describeRepairs(
  raw: PopulationSpecLLM,
  spec: PopulationSpec,
  ctx: PopulationSpecContext,
  filledFromSource: number,
): string[] {
  const fixed = Boolean(ctx.fixedSegments?.length);
  const notes = [
    !fixed && raw.segments.length > 8 && `segments trimmed to 8 from ${raw.segments.length}`,
    !fixed &&
      spec.segments.some((s, i) => Math.abs(s.share - (raw.segments[i]?.share ?? 0)) > 0.0005) &&
      "segment shares renormalised",
    !raw.segments.some((s) => isSkeptical(s)) &&
      `skeptic segment: ${spec.segments.find((s) => s.isSkeptic)?.id ?? "?"}`,
    raw.segments.some((s) => s.baseline.awareness > awarenessCap(raw.subject.isPublic)) &&
      "baseline awareness capped",
    spec.communities.length > raw.communities.length && "communities filled from the template",
    !raw.namedActors.some((a) => a.role === "brand") && "brand actor added",
    countWords(raw.worldBrief) > 300 && "world brief cut to 300 words",
    countWords(spec.worldBrief) < 150 && "world brief under 150 words",
    // Library segments are complete by design; only a user segment the model skipped is a repair.
    ctx.source === "user" && filledFromSource > 0 && "segment_filled_from_source",
  ];
  return notes.filter((note): note is string => typeof note === "string");
}

/** ENGINE.md section 3.2 rules 1-10. Throws NormalizationError when fewer than 4 segments remain. */
export function normalizePopulationSpec(
  raw: PopulationSpecLLM,
  ctx: PopulationSpecContext,
): NormalizedPopulationSpec {
  const subjectName = truncate(cleanText(raw.subject.name), 80) || "the subject";
  const isPublic = raw.subject.isPublic;
  const normalized = normalizeSegments(raw.segments, ctx);
  const segments = capAwareness(ensureSkeptic(normalized.segments, ctx.source), isPublic);
  const brief =
    cleanText(raw.worldBrief) || `${subjectName} is the subject of this simulated world.`;
  const spec: PopulationSpec = {
    worldBrief: truncate(countWords(brief) > 300 ? cutToSentence(brief, 300) : brief, 3000),
    subject: {
      name: subjectName,
      kind: raw.subject.kind,
      aliases: textList(raw.subject.aliases, 6, 80),
      isPublic,
    },
    competitors: textList(raw.competitors, 8, 80),
    segments,
    namedActors: normalizeActors(raw.namedActors, subjectName),
    communities: normalizeCommunities(raw.communities, segments, ctx.defaultCommunities),
    worldVariables: parseWorldVars(raw.worldVariables),
  };
  const repairs = describeRepairs(raw, spec, ctx, normalized.filledFromSource);
  return NormalizedPopulationSpecSchema.parse({ spec, repairs });
}
