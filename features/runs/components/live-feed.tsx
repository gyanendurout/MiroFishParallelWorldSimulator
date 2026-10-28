"use client";

import { useMemo, useState } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { ReplicaSwitcher, type ReplicaDot } from "@/components/shared/replica-switcher";
import { SegmentedControl } from "@/components/shared/segmented-control";
import { usePrefersReducedMotion } from "@/components/shared/use-media-query";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

import type { PostDto, RunEventDto, RunSegmentRef } from "../page-data";
import { buildThreads, filterPosts, hasActiveFilters, NO_FILTERS, type StreamFilters } from "../feed-model";
import { useLivePosts } from "../hooks";
import { FeedList, type FeedEntry } from "./feed-list";
import { ForumThread } from "./forum-thread";
import { FeedPostBody } from "./post-card";
import { StreamFilterBar } from "./stream-filters";
import { ThreadSheet } from "./thread-sheet";

export type Platform = "feed" | "forum";

export type LiveFeedProps = Readonly<{
  runId: string;
  replicaIndex: number;
  replicaCount: number;
  dotFor: (index: number) => ReplicaDot;
  onReplicaChange: (index: number) => void;
  initialPosts: readonly PostDto[];
  nextCursor: string | null;
  active: boolean;
  segments: readonly RunSegmentRef[];
  events: readonly RunEventDto[];
  totalRounds: number;
  openPostId: string | null;
  onOpenPost: (id: string | null) => void;
  filters: StreamFilters;
  onFiltersChange: (filters: StreamFilters) => void;
  platform: Platform;
  onPlatformChange: (platform: Platform) => void;
}>;

const PLATFORM_OPTIONS = (feed: number, forum: number) => [
  { value: "feed" as const, label: `Feed (${feed})` },
  { value: "forum" as const, label: `Forum (${forum})` },
];

type FeedEmptyProps = Readonly<{
  reason: "before-day-1" | "filtered" | "none-on-platform";
  platform: Platform;
  onClear: () => void;
}>;

/** UI §5.4 empty states of the stream: a quiet world, filters that hide everything, or a platform nobody posted on. */
export function FeedEmpty({ reason, platform, onClear }: FeedEmptyProps) {
  if (reason === "before-day-1") {
    return <EmptyState surface="observatory" title="The world is quiet." body="Posts appear after Day 1, usually within a minute." />;
  }
  if (reason === "none-on-platform") {
    const noun = platform === "feed" ? "feed posts" : "forum threads";
    return <EmptyState title={`No ${noun} in this replica.`} body="Agents posted on the other platform, or this replica has not reached this one yet." />;
  }
  return (
    <EmptyState
      title="No posts match these filters."
      body="Widen the round range or clear a filter."
      action={
        <Button variant="secondary" onClick={onClear}>
          Clear filters
        </Button>
      }
    />
  );
}

/** The observatory stream column: Feed and Forum tabs, replica switcher, follow-live, filters and the virtualised list. */
export function LiveFeed(props: LiveFeedProps) {
  const { runId, segments, filters, platform } = props;
  const reduced = usePrefersReducedMotion();
  const [followChoice, setFollowChoice] = useState<boolean | null>(null);
  const follow = followChoice ?? !reduced;
  const [atTop, setAtTop] = useState(true);
  const live = useLivePosts({ runId, initial: props.initialPosts, nextCursor: props.nextCursor, active: props.active, follow, atTop });
  const arrivalFloor = useState(() => live.state.lastSeq)[0];
  const lookup = useMemo(() => new Map(segments.map((segment) => [segment.id, segment])), [segments]);
  const eventTitles = useMemo(() => new Map(props.events.map((event) => [event.id, event.title])), [props.events]);
  const filtered = useMemo(() => filterPosts(live.state.visible, filters), [live.state.visible, filters]);
  const feedPosts = filtered.filter((post) => post.platform === "feed");
  const forumPosts = filtered.filter((post) => post.platform === "forum");
  const threads = useMemo(() => buildThreads(forumPosts), [forumPosts]);
  const entries: FeedEntry[] =
    platform === "feed"
      ? feedPosts.map((post) => ({
          id: post.id,
          seq: post.seq,
          node: <FeedPostBody post={post} segments={lookup} eventTitle={post.runEventId ? eventTitles.get(post.runEventId) : null} />,
        }))
      : threads.map((thread) => ({
          id: thread.post.id,
          seq: thread.post.seq,
          node: <ForumThread thread={thread} segments={lookup} onOpen={props.onOpenPost} />,
        }));
  const nothingYet = live.state.visible.length === 0;
  return (
    <section aria-label="Live stream" className="flex flex-col gap-3 rounded-lg border border-border bg-card/95 p-3 md:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="kicker">Live · Replica {props.replicaIndex + 1} of {props.replicaCount}</p>
        <ReplicaSwitcher count={props.replicaCount} value={props.replicaIndex} onChange={props.onReplicaChange} dotFor={props.dotFor} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl label="Stream" name="stream-platform" options={PLATFORM_OPTIONS(feedPosts.length, threads.length)} value={platform} onChange={props.onPlatformChange} className="max-lg:hidden" />
        <label className="flex items-center gap-2 text-sm">
          <Switch size="sm" checked={follow} onCheckedChange={setFollowChoice} aria-label="Follow live" />
          Follow live
        </label>
      </div>
      <StreamFilterBar filters={filters} segments={segments} totalRounds={props.totalRounds} onChange={props.onFiltersChange} />
      {live.showError ? (
        <p role="status" className="flex flex-wrap items-center gap-2 text-sm text-warning-ink">
          Live updates paused. Retrying in 5 s.
          <Button size="sm" variant="ghost" onClick={live.retryNow}>
            Retry now
          </Button>
        </p>
      ) : null}
      {nothingYet || entries.length === 0 ? (
        <FeedEmpty
          reason={nothingYet ? "before-day-1" : hasActiveFilters(filters) ? "filtered" : "none-on-platform"}
          platform={platform}
          onClear={() => props.onFiltersChange(NO_FILTERS)}
        />
      ) : (
        <FeedList
          label={platform === "feed" ? "Feed posts" : "Forum threads"}
          entries={entries}
          arrivalFloor={arrivalFloor}
          pendingCount={live.state.pending.length}
          hasOlder={live.state.nextCursor !== null}
          busy={false}
          onAtTopChange={setAtTop}
          onShowPending={live.showPending}
          onLoadOlder={() => void live.loadOlder()}
          onOpen={props.onOpenPost}
        />
      )}
      <ThreadSheet runId={runId} postId={props.openPostId} localPosts={live.state.visible} segments={lookup} onClose={() => props.onOpenPost(null)} />
    </section>
  );
}
