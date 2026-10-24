// lib/ai/prompts/agent-turn.ts — the agent-turn prompt and its mock context (ENGINE §9.2, §19)
import type { AgentTurnMock } from "@/lib/ai/mock";
import type { WorldVars } from "@/lib/engine/schemas";
import { truncate } from "@/lib/engine/schemas/normalize";

import { block, lines, untrusted, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "agent-turn@1";
/** Item, reply and shown-reply text is cut to this many code points (ENGINE §9.2). */
export const ITEM_CHARS = 180;

export type TurnPromptItem = {
  readonly ref: string;
  readonly kind: "post" | "thread";
  readonly handle: string;
  readonly simLabel: string;
  readonly likes: number;
  readonly replies: number;
  readonly community: string | null;
  readonly title: string | null;
  readonly text: string;
  readonly sentiment: number;
  /** Up to two replies shown inside a thread (display only, not targetable — plan decision D15). */
  readonly shownReplies: readonly {
    readonly handle: string;
    readonly simLabel: string;
    readonly text: string;
  }[];
};
export type TurnPromptReply = {
  readonly ref: string;
  readonly handle: string;
  readonly simLabel: string;
  readonly text: string;
  readonly sentiment: number;
};
/** What the prompt does not show; only the mock reads it (ENGINE §19). */
export type TurnMockNumbers = Omit<AgentTurnMock, "shown" | "subjectName" | "hasPriceVariable">;
export type TurnPromptMemory = {
  readonly exposures: readonly string[];
  readonly ownActions: readonly string[];
  readonly interactions: readonly string[];
  readonly summary: string | null;
};
export type AgentTurnPromptInput = {
  readonly blockA: string;
  readonly blockB: string;
  readonly subject: string;
  readonly clock: {
    readonly simLabel: string;
    readonly round: number;
    readonly totalRounds: number;
  };
  readonly state: {
    readonly aware: boolean;
    readonly sentiment: number;
    readonly sentimentWord: string;
    readonly intent: number;
    readonly intentWord: string;
    readonly stanceText: string;
  };
  readonly worldVars: WorldVars;
  readonly eventTitles: readonly string[];
  readonly memory: TurnPromptMemory;
  readonly repliesToMe: readonly TurnPromptReply[];
  readonly items: readonly TurnPromptItem[];
  readonly communities: readonly string[];
  readonly numbers: TurnMockNumbers;
};

const cut = (t: string): string => truncate(t.replace(/\s+/g, " ").trim(), ITEM_CHARS);
const money = (k: string, v: string | number | boolean): string =>
  k === "price" && typeof v === "number" ? `$${v}` : String(v);

function itemLines(item: TurnPromptItem): string[] {
  const where = item.community ? ` · in ${item.community}` : "";
  const title = item.title ? `${item.title} — ` : "";
  const head = `${item.handle} · ${item.simLabel}${where} · ${item.likes} likes · ${item.replies} replies: ${title}${cut(item.text)}`;
  const replies = item.shownReplies.map(
    (r, k) =>
      `  ${untrusted("reply", `${item.ref}-r${k + 1}`, `${r.handle} · ${r.simLabel}: ${cut(r.text)}`)}`,
  );
  return [untrusted(item.kind, item.ref, head), ...replies];
}

/** One item as it appears in the prompt (the turn budget measures items with it). */
export function renderTurnItem(item: TurnPromptItem): string {
  return itemLines(item).join("\n");
}

/** One reply to the agent as it appears in the prompt. */
export function renderTurnReply(reply: TurnPromptReply): string {
  return untrusted("reply", reply.ref, `${reply.handle} · ${reply.simLabel}: ${cut(reply.text)}`);
}

function turnMock(input: AgentTurnPromptInput): AgentTurnMock {
  const shown = [
    ...input.items.map((i) => ({ ref: i.ref, sentiment: i.sentiment, authorHandle: i.handle })),
    ...input.repliesToMe.map((r) => ({
      ref: r.ref,
      sentiment: r.sentiment,
      authorHandle: r.handle,
    })),
  ];
  return {
    ...input.numbers,
    subjectName: input.subject,
    hasPriceVariable: typeof input.worldVars.price === "number",
    shown,
  };
}

function stateLines(input: AgentTurnPromptInput): string[] {
  const s = input.state;
  const aware = s.aware
    ? `You know about ${input.subject}.`
    : `You have not heard of ${input.subject} yet.`;
  return [
    "Your current state:",
    `- ${aware} Feeling ${s.sentiment.toFixed(2)} ("${s.sentimentWord}"); likelihood to buy ${s.intent.toFixed(2)} ("${s.intentWord}").`,
    `- Stance: ${untrusted("memory", "stance", s.stanceText)}`,
  ];
}

function factLines(input: AgentTurnPromptInput): string[] {
  const vars = Object.entries(input.worldVars)
    .map(([k, v]) => `${k}: ${money(k, v)}`)
    .join(", ");
  return [
    "Today's facts:",
    `- ${vars || "no world variables"}`,
    ...(input.eventTitles.length > 0
      ? [`- Events this round: ${untrusted("post", "events", input.eventTitles.join("; "))}`]
      : []),
  ];
}

/** Model-written memory and other agents' text are data, so every line is untrusted `memory`. */
function memoryLines(m: TurnPromptMemory): string[] {
  const entries = [
    ...(m.summary ? [["summary", m.summary] as const] : []),
    ...m.exposures.map((g, i) => [`seen ${i + 1}`, g] as const),
    ...m.ownActions.map((a, i) => [`own ${i + 1}`, a] as const),
    ...m.interactions.map((x, i) => [`interaction ${i + 1}`, x] as const),
  ];
  return [
    "Your memory:",
    ...(entries.length === 0
      ? ["- nothing yet"]
      : entries.map(([ref, text]) => `- ${untrusted("memory", ref, text)}`)),
  ];
}

const INSTRUCTIONS = [
  "What to do:",
  "- Take up to 3 actions, or none. Reply to, quote, repost or like only the P, T and R refs above (replies inside a thread are context only); follow only @handles shown above.",
  "- Report evidence (-2 strongly against … +2 strongly for) and your updated state honestly; add a one-sentence memoryNote.",
] as const;

/** ENGINE §9.2: system = cached blocks A and B; user = clock, state, facts, memory, replies, items, instructions. */
export function buildAgentTurnPrompt(input: AgentTurnPromptInput): BuiltPrompt<AgentTurnMock> {
  const limits = `- Feed posts at most 280 characters; Forum posts at most 800 and only in your communities (${input.communities.join(", ") || "none"}); a new Forum thread gets a title of at most 120 characters.`;
  const prompt = lines(
    `Now: ${input.clock.simLabel} (round ${input.clock.round} of ${input.clock.totalRounds})`,
    "",
    ...stateLines(input),
    "",
    ...factLines(input),
    "",
    ...memoryLines(input.memory),
    "",
    "Replies and mentions to you:",
    ...(input.repliesToMe.length === 0 ? ["- none"] : input.repliesToMe.map(renderTurnReply)),
    "",
    "What you see:",
    ...(input.items.length === 0 ? ["- nothing new"] : input.items.flatMap(itemLines)),
    "",
    INSTRUCTIONS[0],
    INSTRUCTIONS[1],
    limits,
    INSTRUCTIONS[2],
  );
  return {
    instructions: [block(input.blockA, true), block(input.blockB, true)],
    prompt,
    mock: turnMock(input),
  };
}
