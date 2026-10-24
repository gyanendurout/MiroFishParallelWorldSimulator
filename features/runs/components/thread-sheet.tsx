"use client";

import { useEffect, useMemo, useState } from "react";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";

import type { PostDto } from "../contract-stub";
import { buildThreads } from "../feed-model";
import { ForumThread } from "./forum-thread";
import type { SegmentLookup } from "./post-card";

const FIXTURE_PREFIX = "fx-";
const UNLIMITED_DEPTH = 99;

type ThreadSheetProps = Readonly<{
  runId: string;
  /** A post id (root or reply); its thread opens. Null closes the sheet. */
  postId: string | null;
  localPosts: readonly PostDto[];
  segments: SegmentLookup;
  onClose: () => void;
}>;

type Envelope = { ok: true; data: { items: readonly PostDto[] } } | { ok: false; error: { message: string } };

/** R21 thread mode in a Sheet; the content sets the observatory scope because portals render in paper scope (UI §10.2). */
export function ThreadSheet({ runId, postId, localPosts, segments, onClose }: ThreadSheetProps) {
  const rootId = useMemo(() => localPosts.find((post) => post.id === postId)?.rootPostId ?? postId, [localPosts, postId]);
  const local = useMemo(() => localPosts.filter((post) => post.id === rootId || post.rootPostId === rootId), [localPosts, rootId]);
  const [remote, setRemote] = useState<{ root: string; posts: readonly PostDto[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const needsFetch = rootId !== null && !runId.startsWith(FIXTURE_PREFIX) && remote?.root !== rootId;

  useEffect(() => {
    if (!needsFetch || rootId === null) return;
    let cancelled = false;
    fetch(`/api/runs/${runId}/posts?threadId=${encodeURIComponent(rootId)}`)
      .then((response) => response.json() as Promise<Envelope>)
      .then((body) => {
        if (cancelled) return;
        if (body.ok) setRemote({ root: rootId, posts: body.data.items });
        else setFailed(true);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [needsFetch, rootId, runId]);

  const posts = remote?.root === rootId ? remote.posts : local;
  const [thread] = buildThreads(posts);
  return (
    <Sheet open={postId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" data-surface="observatory" className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="font-heading text-display-sm">Thread</SheetTitle>
          <SheetDescription>Simulated posts, in order. Nothing here is real.</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">
          {thread ? <ForumThread thread={thread} segments={segments} onOpen={() => undefined} maxDepth={UNLIMITED_DEPTH} /> : null}
          {!thread && !failed ? <Skeleton className="h-40 w-full" /> : null}
          {!thread && failed ? <p className="text-sm text-muted-foreground">This thread couldn’t be loaded. Close and try again.</p> : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
