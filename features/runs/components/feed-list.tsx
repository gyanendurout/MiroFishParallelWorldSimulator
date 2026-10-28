"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowUpIcon } from "lucide-react";
import { useCallback, useRef, type KeyboardEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type FeedEntry = Readonly<{ id: string; seq: number; node: ReactNode }>;

type FeedListProps = Readonly<{
  label: string;
  entries: readonly FeedEntry[];
  /** Seq of the newest entry present at mount: later arrivals animate in. */
  arrivalFloor: number;
  pendingCount: number;
  hasOlder: boolean;
  busy: boolean;
  onAtTopChange: (atTop: boolean) => void;
  onShowPending: () => void;
  onLoadOlder: () => void;
  onOpen: (id: string) => void;
}>;

const ESTIMATED_ROW = 168;
const OVERSCAN = 6;
const TOP_THRESHOLD = 8;
const ANIMATED_ARRIVALS = 6;
const ARRIVAL_STAGGER_MS = 40;
const NEXT_KEYS = new Set(["PageDown", "j", "J"]);
const PREVIOUS_KEYS = new Set(["PageUp", "k", "K"]);

/** APG feed: `role="feed"` of articles; Page Down/Up and J/K move between them, Enter or R opens the thread. */
export function FeedList(props: FeedListProps) {
  const { entries, pendingCount } = props;
  const scroller = useRef<HTMLDivElement>(null);
  // TanStack Virtual returns unmemoizable functions; this component opts out of the React Compiler by design.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ESTIMATED_ROW,
    overscan: OVERSCAN,
    getItemKey: (index) => entries[index]?.id ?? index,
  });
  const focusIndex = useCallback(
    (index: number) => {
      const target = Math.max(0, Math.min(entries.length - 1, index));
      virtualizer.scrollToIndex(target);
      requestAnimationFrame(() => scroller.current?.querySelector<HTMLElement>(`[data-index="${target}"]`)?.focus());
    },
    [entries.length, virtualizer],
  );
  const onKeyDown = (event: KeyboardEvent<HTMLElement>, index: number, id: string) => {
    if ((event.target as HTMLElement).closest("button, a, input, select, summary")) return;
    if (NEXT_KEYS.has(event.key)) {
      event.preventDefault();
      focusIndex(index + 1);
    } else if (PREVIOUS_KEYS.has(event.key)) {
      event.preventDefault();
      focusIndex(index - 1);
    } else if (event.key === "Enter" || event.key === "r" || event.key === "R") {
      event.preventDefault();
      props.onOpen(id);
    }
  };
  const showPending = () => {
    props.onShowPending();
    scroller.current?.scrollTo({ top: 0 });
  };
  return (
    <div className="relative flex flex-col gap-2">
      {pendingCount > 0 ? (
        <Button size="sm" variant="primary" className="absolute top-2 left-1/2 z-(--z-sticky) -translate-x-1/2 shadow-lift" icon={<ArrowUpIcon aria-hidden />} onClick={showPending}>
          {pendingCount} new {pendingCount === 1 ? "post" : "posts"}
        </Button>
      ) : null}
      <div
        ref={scroller}
        onScroll={(event) => props.onAtTopChange(event.currentTarget.scrollTop < TOP_THRESHOLD)}
        className="h-[min(70dvh,48rem)] overflow-y-auto rounded-md lg:h-[calc(100dvh-14rem)]"
      >
        <div role="feed" aria-label={props.label} aria-busy={props.busy} className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((item) => {
            const entry = entries[item.index];
            if (!entry) return null;
            const arrived = entry.seq > props.arrivalFloor && item.index < ANIMATED_ARRIVALS;
            return (
              <article
                key={entry.id}
                ref={virtualizer.measureElement}
                data-index={item.index}
                aria-posinset={item.index + 1}
                aria-setsize={props.hasOlder ? -1 : entries.length}
                tabIndex={0}
                onKeyDown={(event) => onKeyDown(event, item.index, entry.id)}
                className={cn("absolute inset-x-0 border-b border-border px-3 py-4 outline-offset-[-2px] md:px-4", arrived && "motion-safe:animate-arrive")}
                style={{ transform: `translateY(${item.start}px)`, animationDelay: arrived ? `${item.index * ARRIVAL_STAGGER_MS}ms` : undefined }}
              >
                {entry.node}
              </article>
            );
          })}
        </div>
      </div>
      {props.hasOlder ? (
        <Button variant="secondary" size="sm" className="self-center" onClick={props.onLoadOlder}>
          Load older posts
        </Button>
      ) : null}
    </div>
  );
}
