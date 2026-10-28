"use client";

import Link from "next/link";
import { useRef, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils";
import { scenarioHref } from "@/lib/utils/routes";

import { HUB_TABS, HUB_TAB_LABEL, type HubTab } from "../hub-tabs-model";

type HubTabsProps = Readonly<{
  scenarioId: string;
  current: HubTab;
  counts?: Readonly<Partial<Record<HubTab, number>>>;
}>;

/**
 * UI §6.3: tabs are URL state (PD-24) and plain links (PD-28), so they deep-link and keep scroll. ←/→/Home/End move
 * focus between them (UI §9.3); Enter follows the link.
 */
export function HubTabs({ scenarioId, current, counts }: HubTabsProps) {
  const listRef = useRef<HTMLElement>(null);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const links = [...(listRef.current?.querySelectorAll<HTMLAnchorElement>("a") ?? [])];
    const index = links.findIndex((link) => link === document.activeElement);
    const last = links.length - 1;
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % links.length
        : event.key === "ArrowLeft"
          ? (index - 1 + links.length) % links.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null || index === -1) return;
    event.preventDefault();
    links[next]?.focus();
  };
  return (
    <nav
      ref={listRef}
      aria-label="Scenario sections"
      onKeyDown={onKeyDown}
      className="-mx-gutter overflow-x-auto border-b border-border px-gutter [mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%-1rem),transparent)] md:mx-0 md:px-0 md:[mask-image:none]"
    >
      <ul className="flex min-w-max gap-6">
        {HUB_TABS.map((tab) => {
          const active = tab === current;
          const count = counts?.[tab];
          return (
            <li key={tab}>
              <Link
                href={scenarioHref(scenarioId, { tab })}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative inline-flex min-h-11 items-center gap-1.5 py-2 text-md text-muted-foreground transition-colors duration-(--dur-2) hover:text-foreground",
                  "after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-primary after:opacity-0 after:transition-opacity after:duration-(--dur-3)",
                  active && "font-semibold text-foreground after:opacity-100",
                )}
              >
                {HUB_TAB_LABEL[tab]}
                {count ? <span className="readout text-xs text-muted-foreground">{count}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
