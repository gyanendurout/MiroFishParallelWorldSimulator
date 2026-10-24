import { z } from "zod";

import { SignedUnitSchema, SlugSchema, UnitSchema } from "./common";
import { PlatformEnum, type Platform } from "./enums";
import {
  clamp,
  clamp01,
  clampSigned,
  cleanText,
  containsTerm,
  cutToSentence,
  slugList,
  truncate,
  truncateAtWord,
  truncateWords,
} from "./normalize";
import { PLATFORM_CHAR_LIMITS } from "./agent";

/** Forum thread titles: DATA_MODEL posts.title (addendum G12), code points like the DB check. */
export const THREAD_TITLE_MAX = 120;
/** A derived title is the content's first sentence within its first 12 words (plan decision D48). */
const DERIVED_TITLE_WORDS = 12;

/* ---- domain (ENGINE.md section 9.1) ---- */
export const ContentActionSchema = z
  .object({
    type: z.enum(["post", "reply", "repost", "quote"]),
    platform: PlatformEnum,
    community: SlugSchema.optional(),
    /** Forum thread posts only. */
    title: z.string().min(1).optional(),
    targetPostId: z.uuid().optional(),
    content: z.string().max(800),
    sentiment: SignedUnitSchema,
    topics: z.array(SlugSchema).max(5),
    mentionsSubject: z.boolean(),
  })
  .refine((a) => Array.from(a.content).length <= PLATFORM_CHAR_LIMITS[a.platform], {
    message: "content longer than the platform allows",
  })
  .refine(
    (a) =>
      a.title === undefined ||
      (a.type === "post" &&
        a.platform === "forum" &&
        Array.from(a.title).length <= THREAD_TITLE_MAX),
    { message: "only Forum thread posts carry a title of at most 120 characters" },
  );
export const SocialActionSchema = z.object({
  type: z.enum(["like", "follow"]),
  targetId: z.uuid(),
});
export const NoneActionSchema = z.object({ type: z.literal("none") });
export const AgentActionSchema = z.union([
  ContentActionSchema,
  SocialActionSchema,
  NoneActionSchema,
]);
export type ContentAction = z.infer<typeof ContentActionSchema>;
export type SocialAction = z.infer<typeof SocialActionSchema>;
export type NoneAction = z.infer<typeof NoneActionSchema>;
export type AgentAction = z.infer<typeof AgentActionSchema>;

export const TurnStateSchema = z.object({
  awareness: UnitSchema,
  sentiment: SignedUnitSchema,
  intent: UnitSchema,
  stanceText: z.string().max(200),
  confidence: UnitSchema,
  evidence: z.int().min(-2).max(2),
});
export const AgentTurnSchema = z.object({
  innerThought: z.string().max(200),
  actions: z.array(AgentActionSchema).min(1).max(3),
  state: TurnStateSchema,
  memoryNote: z.string().max(200),
});
export type TurnState = z.infer<typeof TurnStateSchema>;
export type AgentTurn = z.infer<typeof AgentTurnSchema>;

/* ---- wire ---- */
export const AGENT_ACTION_TYPES = [
  "post",
  "reply",
  "repost",
  "quote",
  "like",
  "follow",
  "none",
] as const;
export const AgentTurnLLMSchema = z.object({
  innerThought: z.string().describe("one sentence, never shown to others"),
  actions: z.array(
    z.object({
      type: z.enum(AGENT_ACTION_TYPES),
      platform: PlatformEnum.nullable(),
      community: z.string().nullable(),
      title: z
        .string()
        .nullable()
        .describe("Forum thread posts only: a title of at most 120 characters"),
      target: z
        .string()
        .nullable()
        .describe("a ref you were shown (P1-P8, T1-T5, R1-R3) or an @handle"),
      content: z.string().nullable(),
      sentiment: z.number().nullable().describe("-1 to 1 toward the subject"),
      topics: z.array(z.string()),
      mentionsSubject: z.boolean().nullable(),
    }),
  ),
  state: z.object({
    awareness: z.number().describe("0 to 1"),
    sentiment: z.number().describe("-1 to 1"),
    intent: z.number().describe("0 to 1, likelihood to buy"),
    stanceText: z.string(),
    confidence: z.number().describe("0 to 1"),
    evidence: z.number().describe("integer: -2 strongly against, 0 no change, 2 strongly for"),
  }),
  memoryNote: z.string().describe("one sentence to remember"),
});
export type AgentTurnLLM = z.infer<typeof AgentTurnLLMSchema>;
type RawAction = AgentTurnLLM["actions"][number];

/* ---- bridge (ENGINE.md section 9.3 steps 1-8; the drift guard and fallback are engine steps) ---- */
export interface ShownItem {
  /** Prompt ref: P1..P8 posts, T1..T5 thread roots, R1..R3 replies. */
  readonly ref: string;
  readonly postId: string;
  readonly authorAgentId: string | null;
  readonly authorHandle: string | null;
  readonly platform: Platform;
  readonly community: string | null;
  /** A reply shown inside a thread: its author may be followed, the reply itself is context only (D15). */
  readonly followOnly?: boolean;
}
export interface AgentTurnContext {
  readonly selfAgentId: string;
  readonly ownHandle: string;
  readonly shown: readonly ShownItem[];
  readonly likedPostIds: ReadonlySet<string>;
  readonly followedAgentIds: ReadonlySet<string>;
  readonly platformsUsed: readonly Platform[];
  readonly communities: readonly string[];
  /** Subject name and aliases for the word-boundary mention check. */
  readonly subjectTerms: readonly string[];
  readonly previous: { readonly awareness: number };
  readonly exposedToSubject: boolean;
}
export const DROP_REASONS = [
  "invalid_target",
  "self_target",
  "duplicate",
  "empty_content",
  "too_many",
] as const;
export const NormalizedAgentTurnSchema = z.object({
  turn: AgentTurnSchema,
  dropped: z.array(z.object({ type: z.string(), reason: z.enum(DROP_REASONS) })),
});
export type NormalizedAgentTurn = z.infer<typeof NormalizedAgentTurnSchema>;
type Drop = NormalizedAgentTurn["dropped"][number];
interface Acc {
  readonly actions: readonly AgentAction[];
  readonly dropped: readonly Drop[];
  readonly likes: ReadonlySet<string>;
  readonly follows: ReadonlySet<string>;
  /** `type:postId` of this turn's replies, reposts and quotes (one of each type per target). */
  readonly replies: ReadonlySet<string>;
}
const EMPTY_ACC: Acc = {
  actions: [],
  dropped: [],
  likes: new Set(),
  follows: new Set(),
  replies: new Set(),
};
const plus = (set: ReadonlySet<string>, value: string): ReadonlySet<string> =>
  new Set([...set, value]);
const dropAs = (acc: Acc, type: string, reason: Drop["reason"]): Acc => ({
  ...acc,
  dropped: [...acc.dropped, { type, reason }],
});

const byRef = (items: readonly ShownItem[], target: string | null): ShownItem | undefined =>
  items.find((item) => item.ref.toLowerCase() === (target ?? "").trim().toLowerCase());

/** Targets of likes, replies, reposts and quotes: shown items that are not context-only. */
const findShown = (ctx: AgentTurnContext, target: string | null): ShownItem | undefined =>
  byRef(
    ctx.shown.filter((item) => item.followOnly !== true),
    target,
  );

/** Follows may name the author of any shown item, thread replies included (rule 4). */
function resolveFollow(raw: RawAction, ctx: AgentTurnContext): string | null {
  const handle = (raw.target ?? "").trim().toLowerCase();
  const byHandle = ctx.shown.find((item) => item.authorHandle?.toLowerCase() === handle);
  return (byHandle ?? byRef(ctx.shown, raw.target))?.authorAgentId ?? null;
}

/** Rules 2-4 for likes and follows: listed targets only, never oneself, never twice. */
function socialStep(raw: RawAction, ctx: AgentTurnContext, acc: Acc): Acc {
  if (raw.type === "follow") {
    const agentId = resolveFollow(raw, ctx);
    if (!agentId) return dropAs(acc, raw.type, "invalid_target");
    if (agentId === ctx.selfAgentId) return dropAs(acc, raw.type, "self_target");
    if (ctx.followedAgentIds.has(agentId) || acc.follows.has(agentId))
      return dropAs(acc, raw.type, "duplicate");
    const action: SocialAction = { type: "follow", targetId: agentId };
    return { ...acc, actions: [...acc.actions, action], follows: plus(acc.follows, agentId) };
  }
  const item = findShown(ctx, raw.target);
  if (!item) return dropAs(acc, raw.type, "invalid_target");
  if (item.authorAgentId === ctx.selfAgentId) return dropAs(acc, raw.type, "self_target");
  if (ctx.likedPostIds.has(item.postId) || acc.likes.has(item.postId))
    return dropAs(acc, raw.type, "duplicate");
  const action: SocialAction = { type: "like", targetId: item.postId };
  return { ...acc, actions: [...acc.actions, action], likes: plus(acc.likes, item.postId) };
}

function cleanContent(raw: string | null, ctx: AgentTurnContext): string {
  const own = ctx.ownHandle.toLowerCase();
  const text = cleanText(raw ?? "");
  return text.toLowerCase().startsWith(`${own}:`) ? text.slice(own.length + 1).trim() : text;
}

/** Rule 5 for new posts: a platform the agent uses; Forum posts go to one of its communities. */
function placePost(
  raw: RawAction,
  ctx: AgentTurnContext,
): { platform: Platform; community?: string } {
  const wanted = raw.platform ?? ctx.platformsUsed[0] ?? "feed";
  const usable = ctx.platformsUsed.includes(wanted) ? wanted : (ctx.platformsUsed[0] ?? "feed");
  const first = ctx.communities[0];
  if (usable === "feed" || !first) return { platform: "feed" };
  const community =
    raw.community && ctx.communities.includes(raw.community) ? raw.community : first;
  return { platform: "forum", community };
}

/** Rule 6 for Forum thread roots: the model's title cleaned and cut at a word, else the content's first sentence. */
export function threadTitle(raw: string | null, content: string): string {
  const own = truncateAtWord(cleanText(raw ?? ""), THREAD_TITLE_MAX);
  return own !== ""
    ? own
    : truncateAtWord(cutToSentence(content, DERIVED_TITLE_WORDS), THREAD_TITLE_MAX);
}

/** Rules 2, 3, 5, 6 and 7 for posts, replies, reposts and quotes. */
function contentStep(raw: RawAction, ctx: AgentTurnContext, acc: Acc, state: TurnState): Acc {
  const kind = raw.type as ContentAction["type"];
  const target = kind === "post" ? undefined : findShown(ctx, raw.target);
  if (kind !== "post" && !target) return dropAs(acc, kind, "invalid_target");
  if (target && target.authorAgentId === ctx.selfAgentId) return dropAs(acc, kind, "self_target");
  // The Forum has no reshares: reposts and quotes of a Forum post become replies.
  const type = target && target.platform === "forum" ? "reply" : kind;
  const targetKey = target ? `${type}:${target.postId}` : null;
  if (targetKey !== null && acc.replies.has(targetKey)) return dropAs(acc, type, "duplicate");
  const place = target
    ? { platform: target.platform, community: target.community ?? undefined }
    : placePost(raw, ctx);
  const content = truncateAtWord(
    cleanContent(raw.content, ctx),
    PLATFORM_CHAR_LIMITS[place.platform],
  );
  if (content === "" && type !== "repost") return dropAs(acc, type, "empty_content");
  const title =
    type === "post" && place.platform === "forum" ? threadTitle(raw.title, content) : "";
  const action: ContentAction = {
    type,
    ...place,
    ...(title !== "" ? { title } : {}),
    ...(target ? { targetPostId: target.postId } : {}),
    content,
    sentiment: raw.sentiment === null ? state.sentiment : clampSigned(raw.sentiment),
    topics: slugList(raw.topics, 5),
    mentionsSubject: raw.mentionsSubject === true || containsTerm(content, ctx.subjectTerms),
  };
  const replies = targetKey === null ? acc.replies : plus(acc.replies, targetKey);
  return { ...acc, actions: [...acc.actions, action], replies };
}

/** Rule 8: clamp; integer evidence -2..2; the model's awareness counts only when it saw the subject. */
function normalizeState(raw: AgentTurnLLM["state"], ctx: AgentTurnContext): TurnState {
  const mayChangeAwareness = ctx.exposedToSubject || ctx.previous.awareness >= 0.5;
  return {
    awareness: mayChangeAwareness ? clamp01(raw.awareness) : ctx.previous.awareness,
    sentiment: clampSigned(raw.sentiment),
    intent: clamp01(raw.intent),
    stanceText: truncate(cleanText(raw.stanceText), 200),
    confidence: clamp01(raw.confidence),
    evidence: Math.round(clamp(raw.evidence, -2, 2)),
  };
}

export const MAX_TURN_ACTIONS = 3;

export function normalizeAgentTurn(raw: AgentTurnLLM, ctx: AgentTurnContext): NormalizedAgentTurn {
  const state = normalizeState(raw.state, ctx);
  // Rule 1: the first three actions that are not `none`; later ones are dropped before validation.
  const requested = raw.actions.filter((a) => a.type !== "none");
  const acc = requested
    .slice(0, MAX_TURN_ACTIONS)
    .reduce<Acc>(
      (current, a) =>
        a.type === "like" || a.type === "follow"
          ? socialStep(a, ctx, current)
          : contentStep(a, ctx, current, state),
      EMPTY_ACC,
    );
  const overflow = requested
    .slice(MAX_TURN_ACTIONS)
    .map((a) => ({ type: a.type, reason: "too_many" as const }));
  const none: AgentAction = { type: "none" };
  const turn = {
    innerThought: truncate(cleanText(raw.innerThought), 200),
    actions: acc.actions.length > 0 ? acc.actions : [none],
    state,
    memoryNote: truncate(cleanText(raw.memoryNote), 200),
  };
  return NormalizedAgentTurnSchema.parse({ turn, dropped: [...acc.dropped, ...overflow] });
}

/* ---- memory_summary (ENGINE.md section 11) ---- */
export const MemorySummaryLLMSchema = z.object({
  summary: z.string().describe("at most 120 words"),
});
export const MemorySummarySchema = z.object({ summary: z.string().max(1200) });
export type MemorySummaryLLM = z.infer<typeof MemorySummaryLLMSchema>;
export type MemorySummary = z.infer<typeof MemorySummarySchema>;
export const MEMORY_SUMMARY_WORDS = 120;

export function normalizeMemorySummary(raw: MemorySummaryLLM): MemorySummary {
  return MemorySummarySchema.parse({
    summary: truncate(truncateWords(cleanText(raw.summary), MEMORY_SUMMARY_WORDS), 1200),
  });
}
