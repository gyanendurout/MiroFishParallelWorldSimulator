"use client";

import Link from "next/link";
import { useRef, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils";

import { interviewHref, type InterviewParams, type InterviewTab } from "../url-state";

const TABS: readonly Readonly<{ tab: InterviewTab; label: string }>[] = [
  { tab: "chat", label: "Chat with one agent" },
  { tab: "panel", label: "Panel survey" },
];

type InterviewTabsProps = Readonly<{ groupId: string; params: InterviewParams }>;

const NEXT_KEY: Readonly<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowLeft: -1 };

/** PD-28: tabs are links (`?tab=`) with ←/→/Home/End roving focus, not role="tablist". */
export function InterviewTabs({ groupId, params }: InterviewTabsProps) {
  const listRef = useRef<HTMLElement>(null);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const links = [...(listRef.current?.querySelectorAll<HTMLAnchorElement>("a") ?? [])];
    const index = links.findIndex((link) => link === document.activeElement);
    if (index === -1) return;
    const step = NEXT_KEY[event.key];
    const target =
      step !== undefined
        ? (index + step + links.length) % links.length
        : { Home: 0, End: links.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    links[target]?.focus();
  };
  return (
    <nav ref={listRef} aria-label="Interview modes" onKeyDown={onKeyDown} className="border-b border-border">
      <ul className="flex gap-6">
        {TABS.map(({ tab, label }) => {
          const active = tab === params.tab;
          return (
            <li key={tab}>
              <Link
                href={interviewHref(groupId, { ...params, tab })}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative inline-flex min-h-11 items-center py-2 text-md text-muted-foreground transition-colors duration-(--dur-2) hover:text-foreground",
                  "after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-primary after:opacity-0 after:transition-opacity after:duration-(--dur-3)",
                  active && "font-semibold text-foreground after:opacity-100",
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
