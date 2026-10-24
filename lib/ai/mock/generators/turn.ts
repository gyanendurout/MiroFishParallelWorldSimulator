import type { ActivityTier } from "@/lib/engine/schemas/enums";
import { clamp01, clampSigned, slugify, truncateWords } from "@/lib/engine/schemas/normalize";
import type { AgentTurnLLM, MemorySummaryLLM } from "@/lib/engine/schemas/turn";
import type { Rng } from "@/lib/utils/rng";

import type { AgentTurnMock, MemorySummaryMock } from "../contexts";
import { NEGATIVE_LINES, NEUTRAL_LINES, OFF_SUBJECT_LINES, POSITIVE_LINES, fill } from "../phrases";

/** Chance of one content action per turn, by activity tier (ENGINE.md section 19). */
export const MOCK_POST_PROBABILITY: Readonly<Record<ActivityTier, number>> = {
  heavy: 0.9,
  regular: 0.7,
  occasional: 0.5,
  lurker: 0.3,
};

type Action = AgentTurnLLM["actions"][number];
const MOCK_TITLE_WORDS = 8;
const blank = {
  platform: null,
  community: null,
  title: null,
  target: null,
  content: null,
  sentiment: null,
  mentionsSubject: null,
};

/** The numeric half of the mock turn (ENGINE.md section 19 formula); draws exactly one normal. */
export function mockTurnState(
  ctx: AgentTurnMock,
  rng: Rng,
): { sentiment: number; intent: number; awareness: number; evidence: number } {
  const prev = ctx.previous;
  const feedMean =
    ctx.shown.length === 0
      ? 0
      : ctx.shown.reduce((sum, item) => sum + item.sentiment, 0) / ctx.shown.length;
  const sentiment = clampSigned(
    prev.sentiment +
      0.35 * (ctx.baseline.sentiment - prev.sentiment) +
      0.25 * (feedMean - prev.sentiment) +
      rng.normal(0, 0.08),
  );
  const evidence = Math.max(-2, Math.min(2, Math.round(5 * (sentiment - prev.sentiment))));
  const priceTerm = ctx.hasPriceVariable ? 0.02 * (ctx.priceSensitivity - 3) : 0;
  const intent = clamp01(
    prev.intent +
      0.3 * (ctx.baseline.intent - prev.intent) +
      0.05 * Math.sign(sentiment) -
      priceTerm,
  );
  const awareness = ctx.exposedToSubject ? Math.max(prev.awareness, 0.6) : prev.awareness;
  return { sentiment, intent, awareness, evidence };
}

function contentAction(ctx: AgentTurnMock, rng: Rng, sentiment: number, aware: boolean): Action {
  const first = ctx.shown[0];
  const reply = first !== undefined && rng.next() < 0.5;
  const mention = aware && rng.next() < 0.7;
  const bank = sentiment > 0.1 ? POSITIVE_LINES : sentiment < -0.1 ? NEGATIVE_LINES : NEUTRAL_LINES;
  const words = {
    subject: ctx.subjectName,
    concern: ctx.segmentConcerns[0] ?? "value",
    topic: ctx.interestTags[0] ?? "the game",
  };
  const content = fill(rng.pick(mention ? bank : OFF_SUBJECT_LINES), words);
  const topics = [...ctx.interestTags.slice(0, 2), ...(mention ? [slugify(ctx.subjectName)] : [])];
  const platform = ctx.platformsUsed[0] ?? "feed";
  const thread = !reply && platform === "forum";
  return {
    ...blank,
    type: reply ? "reply" : "post",
    platform: reply ? null : platform,
    community: thread ? ctx.community : null,
    // A Forum thread's title is its first eight words: no extra draw, so other mock values stay put.
    title: thread ? truncateWords(content, MOCK_TITLE_WORDS) : null,
    target: reply ? (first?.ref ?? null) : null,
    content,
    sentiment,
    topics,
    mentionsSubject: mention,
  };
}

/** ENGINE.md section 19 `agent_turn`: drift toward baseline and feed, then a few tier-dependent actions. */
export function mockAgentTurn(ctx: AgentTurnMock, rng: Rng): AgentTurnLLM {
  const state = mockTurnState(ctx, rng);
  const aware = state.awareness >= 0.5;
  const posts =
    rng.next() < MOCK_POST_PROBABILITY[ctx.activityTier]
      ? [contentAction(ctx, rng, state.sentiment, aware)]
      : [];
  const first = ctx.shown[0];
  const like =
    first !== undefined && rng.next() < 0.6
      ? [{ ...blank, type: "like" as const, target: first.ref, topics: [] }]
      : [];
  const follow =
    first?.authorHandle && rng.next() < 0.1
      ? [{ ...blank, type: "follow" as const, target: first.authorHandle, topics: [] }]
      : [];
  const actions = [...posts, ...like, ...follow];
  const feeling =
    state.sentiment > 0.15 ? "positive" : state.sentiment < -0.15 ? "negative" : "undecided";
  return {
    innerThought: `Feeling ${feeling} after what I saw.`,
    actions: actions.length > 0 ? actions : [{ ...blank, type: "none", topics: [] }],
    state: {
      awareness: state.awareness,
      sentiment: state.sentiment,
      intent: state.intent,
      stanceText: `Leaning ${feeling} about ${ctx.subjectName}.`,
      confidence: ctx.previous.confidence,
      evidence: state.evidence,
    },
    memoryNote: `Saw ${ctx.shown.length} posts and felt ${feeling}.`,
  };
}

/** ENGINE.md section 19 `memory_summary`: the last five notes, cut to 120 words. */
export function mockMemorySummary(ctx: MemorySummaryMock): MemorySummaryLLM {
  return { summary: truncateWords(ctx.notes.slice(-5).join(" "), 120) };
}
