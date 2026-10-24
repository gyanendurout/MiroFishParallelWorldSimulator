"use client";

import { HeartIcon, MessageCircleIcon, Repeat2Icon } from "lucide-react";
import { useState } from "react";

import { AgentAvatar } from "@/components/shared/agent-avatar";
import { SegmentChip } from "@/components/shared/segment-chip";
import { cn } from "@/lib/utils";
import { formatCompactCount } from "@/lib/utils/format";

import type { PostDto, RunSegmentRef } from "../contract-stub";
import { SentimentMeter } from "./sentiment-meter";

export type SegmentLookup = ReadonlyMap<string, RunSegmentRef>;

type AuthorLineProps = Readonly<{ post: PostDto; segments: SegmentLookup; avatar?: boolean }>;

/** Name, @handle, segment chip and the simulated time (never clock time: "Day 3 · 14:20"). */
export function AuthorLine({ post, segments, avatar = true }: AuthorLineProps) {
  const { author } = post;
  if (!("handle" in author)) {
    return (
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-semibold">{author.label}</span>
        <span className="readout text-xs text-muted-foreground">{post.simLabel}</span>
      </div>
    );
  }
  const segment = author.segmentId ? segments.get(author.segmentId) : undefined;
  return (
    <div className="flex items-center gap-2">
      {avatar ? <AgentAvatar name={author.name} slot={segment?.colorSlot ?? null} size={32} /> : null}
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="font-semibold">{author.name}</span>
        <span className="readout text-xs text-muted-foreground">@{author.handle}</span>
        {segment ? <SegmentChip name={segment.name} slot={segment.colorSlot} /> : null}
        {author.influenceTier !== "nano" ? <span className="text-xs text-muted-foreground">· {author.influenceTier} influence</span> : null}
        <span className="readout text-xs text-muted-foreground">{post.simLabel}</span>
      </div>
    </div>
  );
}

function Counts({ post }: { readonly post: PostDto }) {
  const items = [
    { Icon: MessageCircleIcon, n: post.counts.replies, word: "replies" },
    { Icon: Repeat2Icon, n: post.counts.reposts, word: "reposts" },
    { Icon: HeartIcon, n: post.counts.likes, word: "likes" },
  ];
  return (
    <span className="flex items-center gap-3 text-xs text-muted-foreground">
      {items.map(({ Icon, n, word }) => (
        <span key={word} className="inline-flex items-center gap-1">
          <Icon aria-hidden className="size-3.5" />
          <span className="readout">{formatCompactCount(n)}</span>
          <span className="sr-only">{word}</span>
        </span>
      ))}
    </span>
  );
}

type PostCardProps = Readonly<{ post: PostDto; segments: SegmentLookup; eventTitle?: string | null }>;

/** Feed card: event kicker, author line, text, quote embed, sentiment meter and counts (UI §5.4). */
export function FeedPostBody({ post, segments, eventTitle }: PostCardProps) {
  return (
    <div className="flex flex-col gap-2">
      {post.kind === "event" ? <p className="kicker text-signal-ink">◆ Event{eventTitle ? ` · ${eventTitle}` : ""}</p> : null}
      <AuthorLine post={post} segments={segments} />
      <p className="text-md text-pretty">{post.content}</p>
      {post.quoted ? (
        <blockquote className="border-l border-border-strong pl-3 text-sm text-ink-2">
          <span className="readout text-xs">@{post.quoted.handle}</span> {post.quoted.excerpt}
        </blockquote>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SentimentMeter value={post.sentiment} />
        <Counts post={post} />
      </div>
    </div>
  );
}

/** Forum root: community kicker, serif title (G12 resolved), author line, body clamped to 5 lines, score. */
export function ForumPostBody({ post, segments }: PostCardProps) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <p className="kicker">Forum › {post.communitySlug?.replace(/-/g, " ") ?? "General"}</p>
      {post.title ? <h4 className="font-serif text-display-sm text-balance">{post.title}</h4> : null}
      <AuthorLine post={post} segments={segments} avatar={false} />
      <p className={cn("text-md text-pretty", !expanded && "line-clamp-5")}>{post.content}</p>
      {post.content.length > 240 && !expanded ? (
        <button type="button" className="self-start text-sm text-signal-ink underline underline-offset-2" onClick={() => setExpanded(true)}>
          Read more
        </button>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <SentimentMeter value={post.sentiment} />
        <span className="readout text-xs text-muted-foreground">
          <span className="sr-only">Score </span>▲ {post.counts.likes}
        </span>
      </div>
    </div>
  );
}
