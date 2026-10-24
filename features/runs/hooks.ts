"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { usePolledResource } from "@/components/shared/use-polled-resource";
import { useIncrementalPoll } from "@/components/shared/use-incremental-poll";

import type { JobEventDto, PostDto, RunGroupStatusDto } from "./contract-stub";
import { appendLog, feedReducer, type FeedState } from "./feed-model";
import { isTerminalGroup } from "./view-models";

const FIXTURE_PREFIX = "fx-";
const LIVE_POST_LIMIT = 50;
const LOG_LIMIT = 200;

type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

/** Fetches an API route and parses only the envelope (CONVENTIONS §5). */
async function getData<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { accept: "application/json" } });
  const body = (await response.json()) as Envelope<T>;
  if (!body.ok) throw new Error(body.error.message);
  return body.data;
}

/** Fixture ids never reach the API (PD-16), so nothing polls for them. */
const isLiveId = (id: string): boolean => !id.startsWith(FIXTURE_PREFIX);

/** R16, polled with ETag until the group is terminal. */
export function useRunGroupStatus(groupId: string, fallback: RunGroupStatusDto) {
  return usePolledResource<RunGroupStatusDto>({
    url: isLiveId(groupId) ? `/api/run-groups/${groupId}` : null,
    fallbackData: fallback,
    isTerminal: (data) => isTerminalGroup(data.runGroup.status),
    versionOf: (data) => `${data.runGroup.status}:${data.runs.map((run) => `${run.progress.version}:${run.status}`).join(",")}`,
  });
}

type LivePostsOptions = Readonly<{
  runId: string;
  initial: readonly PostDto[];
  nextCursor: string | null;
  active: boolean;
  follow: boolean;
  atTop: boolean;
}>;

/** R21 live mode: posts after the last seen seq; new posts wait behind the pill unless following at the top. */
export function useLivePosts({ runId, initial, nextCursor, active, follow, atTop }: LivePostsOptions) {
  const [state, dispatch] = useReducer(feedReducer<PostDto>, undefined, () =>
    feedReducer<PostDto>({ visible: [], pending: [], lastSeq: 0, nextCursor: null }, { type: "reset", posts: initial, nextCursor }),
  );
  const stateRef = useRef<FeedState<PostDto>>(state);
  const options = useRef({ follow, atTop });
  useEffect(() => {
    stateRef.current = state;
    options.current = { follow, atTop };
  });
  const live = active && isLiveId(runId);
  const tick = useCallback(async () => {
    const page = await getData<{ items: readonly PostDto[] }>(`/api/runs/${runId}/posts?afterSeq=${stateRef.current.lastSeq}&limit=${LIVE_POST_LIMIT}`);
    if (page.items.length === 0) return "unchanged" as const;
    dispatch({ type: "received", posts: page.items, autoInsert: options.current.follow && options.current.atTop });
    return "changed" as const;
  }, [runId]);
  const poll = useIncrementalPoll(tick, live);
  const loadOlder = useCallback(async () => {
    const cursor = stateRef.current.nextCursor;
    if (!cursor || !isLiveId(runId)) return;
    const page = await getData<{ items: readonly PostDto[]; nextCursor: string | null }>(
      `/api/runs/${runId}/posts?cursor=${encodeURIComponent(cursor)}&order=desc&limit=${LIVE_POST_LIMIT}`,
    );
    dispatch({ type: "olderLoaded", posts: page.items, nextCursor: page.nextCursor });
  }, [runId]);
  return { state, showPending: () => dispatch({ type: "showPending" }), loadOlder, ...poll };
}

type RunLogOptions = Readonly<{ runId: string; initial: readonly JobEventDto[]; active: boolean }>;

/** R19 log tail: lines after the last seen seq, appended in order. */
export function useRunLog({ runId, initial, active }: RunLogOptions) {
  const [lines, setLines] = useState<readonly JobEventDto[]>(initial);
  const lastSeq = useRef(initial.at(-1)?.seq ?? 0);
  const tick = useCallback(async () => {
    const data = await getData<{ logs: { items: readonly JobEventDto[]; lastSeq: number } }>(
      `/api/runs/${runId}?logsAfter=${lastSeq.current}&logLimit=${LOG_LIMIT}`,
    );
    if (data.logs.items.length === 0) return "unchanged" as const;
    lastSeq.current = data.logs.lastSeq;
    setLines((current) => appendLog(current, data.logs.items));
    return "changed" as const;
  }, [runId]);
  const poll = useIncrementalPoll(tick, active && isLiveId(runId));
  return { lines, ...poll };
}
