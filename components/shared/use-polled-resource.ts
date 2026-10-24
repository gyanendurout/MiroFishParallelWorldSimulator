"use client";

import { useRef } from "react";
import useSWR from "swr";

import {
  INITIAL_POLL_STATE,
  nextPollDelay,
  pollOnce,
  PollFailure,
  shouldShowPollError,
  type PollCursor,
} from "@/lib/utils/polling";

type Options<T> = Readonly<{
  url: string | null;
  fallbackData: T;
  isTerminal: (data: T) => boolean;
  versionOf?: (data: T) => string;
  fetchImpl?: typeof fetch;
}>;
export type PolledResource<T> = Readonly<{
  data: T;
  isRefreshing: boolean;
  showError: boolean;
  refresh: () => void;
}>;

/**
 * Snapshot polling (PD-08): ETag/304, back-off, paused while hidden (SWR), one immediate poll on return, stops
 * when terminal. One hook per resource per page (in the page's client root); pass the data down.
 */
export function usePolledResource<T>({
  url,
  fallbackData,
  isTerminal,
  versionOf,
  fetchImpl,
}: Options<T>): PolledResource<T> {
  const cursor = useRef<PollCursor<T>>({
    etag: null,
    latest: fallbackData,
    state: INITIAL_POLL_STATE,
  });
  const startsTerminal = isTerminal(fallbackData);
  const fetcher = async (key: string): Promise<T> => {
    try {
      cursor.current = await pollOnce(key, cursor.current, { fetchImpl, versionOf });
      return cursor.current.latest;
    } catch (error) {
      if (error instanceof PollFailure) cursor.current = error.cursor as PollCursor<T>;
      throw error;
    }
  };
  const {
    data = fallbackData,
    error,
    isValidating,
    mutate,
  } = useSWR<T>(url, fetcher, {
    fallbackData,
    keepPreviousData: true,
    revalidateOnMount: !startsTerminal,
    revalidateIfStale: !startsTerminal,
    refreshInterval: (latest) =>
      latest && isTerminal(latest) ? 0 : nextPollDelay(cursor.current.state),
    refreshWhenHidden: false,
    revalidateOnFocus: true,
    shouldRetryOnError: false,
  });
  return {
    data,
    isRefreshing: isValidating,
    // The thrown PollFailure carries the cursor of the failed poll, so render never reads the ref.
    showError: error instanceof PollFailure && shouldShowPollError(error.cursor.state),
    refresh: () => void mutate(),
  };
}
