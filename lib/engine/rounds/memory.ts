// lib/engine/rounds/memory.ts — an agent's bounded memory, derived from stored rows (ENGINE §11)
import { truncate } from "@/lib/engine/schemas/normalize";

import { MEMORY } from "../constants";

/** Own-action lines quote this many code points of the agent's post. */
const OWN_ACTION_CHARS = 80;

export type MemoryPost = {
  readonly id: string;
  readonly seq: number;
  readonly round: number;
  readonly kind: string;
  readonly authorId: string | null;
  readonly authorHandle: string | null;
  readonly content: string;
  readonly parentId: string | null;
  readonly quotedId: string | null;
};
export type MemoryExposure = {
  readonly round: number;
  readonly postIds: readonly string[];
  readonly threadIds: readonly string[];
  readonly seenReplyIds: readonly string[];
};
export type MemoryInput = {
  readonly agentId: string;
  readonly handle: string;
  /** Visible posts of rounds < r (this run's seed copies and run posts). */
  readonly posts: readonly MemoryPost[];
  /** This agent's exposures of rounds < r. */
  readonly exposures: readonly MemoryExposure[];
  readonly likes: readonly { readonly round: number; readonly postId: string }[];
  readonly follows: readonly { readonly round: number; readonly handle: string }[];
  readonly summary: string | null;
};
export type Memory = {
  readonly exposures: readonly string[];
  readonly ownActions: readonly string[];
  readonly interactions: readonly string[];
  readonly summary: string | null;
};

const OWN_VERB: Readonly<Record<string, string>> = {
  post: "posted",
  reply: "replied",
  repost: "reposted",
  quote: "quoted",
};
const OTHER_VERB: Readonly<Record<string, string>> = {
  reply: "replied",
  repost: "reposted",
  quote: "quoted you",
};
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();
const gist = (p: MemoryPost): string =>
  `${p.authorHandle ?? "narrator"}: ${truncate(oneLine(p.content), MEMORY.gistChars)}`;

/** "@handle" as a whole token, case-insensitive (D16 mentions). */
export function mentionPattern(handle: string): RegExp {
  const escaped = handle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\w@])${escaped}(?!\\w)`, "i");
}

function ownActionLines(input: MemoryInput, byId: ReadonlyMap<string, MemoryPost>): string[] {
  const own = input.posts.filter((p) => p.authorId === input.agentId);
  const posted = own.map((p) => ({
    round: p.round,
    order: p.seq,
    line: `You ${OWN_VERB[p.kind] ?? "posted"}: "${truncate(oneLine(p.content), OWN_ACTION_CHARS)}"`,
  }));
  const liked = input.likes.map((l) => ({
    round: l.round,
    order: byId.get(l.postId)?.seq ?? 0,
    line: `You liked a post by ${byId.get(l.postId)?.authorHandle ?? "someone"}`,
  }));
  const followed = input.follows.map((f) => ({
    round: f.round,
    order: 0,
    line: `You followed ${f.handle}`,
  }));
  return [...posted, ...liked, ...followed]
    .toSorted((a, b) => b.round - a.round || b.order - a.order)
    .slice(0, MEMORY.ownActions)
    .map((x) => x.line);
}

function interactionLines(input: MemoryInput): string[] {
  const ownIds = new Set(input.posts.filter((p) => p.authorId === input.agentId).map((p) => p.id));
  const mention = mentionPattern(input.handle);
  const touchesMine = (p: MemoryPost): boolean =>
    ownIds.has(p.parentId ?? "") || ownIds.has(p.quotedId ?? "");
  return input.posts
    .filter((p) => p.authorId !== input.agentId && (touchesMine(p) || mention.test(p.content)))
    .toSorted((a, b) => b.round - a.round || b.seq - a.seq)
    .slice(0, MEMORY.interactions)
    .map((p) => {
      const verb = (touchesMine(p) ? OTHER_VERB[p.kind] : undefined) ?? "mentioned you";
      const quote = truncate(oneLine(p.content), MEMORY.interactionChars);
      return `${p.authorHandle ?? "someone"} ${verb}: "${quote}"`;
    });
}

/** ENGINE §11: ≤ 6 exposure gists (newest round first, rank order), ≤ 3 own actions, ≤ 5 interactions, the latest summary. */
export function buildMemory(input: MemoryInput): Memory {
  const byId = new Map(input.posts.map((p) => [p.id, p]));
  const seen = input.exposures
    .toSorted((a, b) => b.round - a.round)
    .flatMap((e) => [...e.postIds, ...e.threadIds, ...e.seenReplyIds]);
  const exposures = [...new Set(seen)]
    .map((id) => byId.get(id))
    .filter((p): p is MemoryPost => p !== undefined)
    .slice(0, MEMORY.exposures)
    .map(gist);
  return {
    exposures,
    ownActions: ownActionLines(input, byId),
    interactions: interactionLines(input),
    summary: input.summary,
  };
}

/** Due when fewer summaries were written than active_turns / 5 (a deferred refresh runs at the next active turn). */
export function refreshDue(input: {
  readonly activeTurns: number;
  readonly summariesWritten: number;
}): boolean {
  return input.summariesWritten < Math.floor(input.activeTurns / MEMORY.refreshEvery);
}
