"use client";

import { useMediaQuery } from "@/components/shared/use-media-query";

import type { PostDto } from "../contract-stub";
import { trimDepth, type ThreadNode } from "../feed-model";
import { AuthorLine, FeedPostBody, ForumPostBody, type SegmentLookup } from "./post-card";
import { SentimentMeter } from "./sentiment-meter";

const DESKTOP_DEPTH = 3;
const MOBILE_DEPTH = 2;

type ReplyProps = Readonly<{ node: ThreadNode<PostDto>; segments: SegmentLookup; onOpen: (rootId: string) => void; rootId: string }>;

function Replies({ node, segments, onOpen, rootId }: ReplyProps) {
  return (
    <ul className="mt-2 flex flex-col gap-3 border-l border-border-strong pl-3 md:pl-4">
      {node.replies.map((reply) => (
        <li key={reply.post.id} className="flex flex-col gap-1.5">
          <AuthorLine post={reply.post} segments={segments} avatar={false} />
          <p className="text-md text-pretty">{reply.post.content}</p>
          <SentimentMeter value={reply.post.sentiment} />
          {reply.replies.length > 0 ? <Replies node={reply} segments={segments} onOpen={onOpen} rootId={rootId} /> : null}
          {reply.hidden > 0 ? (
            <button type="button" className="self-start text-sm text-signal-ink underline underline-offset-2" onClick={() => onOpen(rootId)}>
              Continue thread → ({reply.hidden} more)
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

type ForumThreadProps = Readonly<{ thread: ThreadNode<PostDto>; segments: SegmentLookup; onOpen: (rootId: string) => void; maxDepth?: number }>;

/** A forum root with replies on 1 px rails, 16 px per level (12 px below 768 px), trimmed at depth 3 (2 on mobile). */
export function ForumThread({ thread, segments, onOpen, maxDepth }: ForumThreadProps) {
  const mobile = useMediaQuery("(max-width: 767px)");
  const trimmed = trimDepth(thread, maxDepth ?? (mobile ? MOBILE_DEPTH : DESKTOP_DEPTH));
  return (
    <div className="flex flex-col">
      {trimmed.post.platform === "feed" ? <FeedPostBody post={trimmed.post} segments={segments} /> : <ForumPostBody post={trimmed.post} segments={segments} />}
      {trimmed.replies.length > 0 ? <Replies node={trimmed} segments={segments} onOpen={onOpen} rootId={trimmed.post.id} /> : null}
    </div>
  );
}
