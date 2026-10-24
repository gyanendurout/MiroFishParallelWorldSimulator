"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";

import type { ReportGroupRef } from "../contract-stub";

type ComparisonHeaderProps = Readonly<{ groups: readonly ReportGroupRef[]; focus: string | null; agents: number; days: number }>;

/** "COMPARING" + one chip per group; `aria-pressed` marks the focus variant, written to `?focus=` (UI §5.6). */
export function ComparisonHeader({ groups, focus, agents, days }: ComparisonHeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const setFocus = (letter: string) => {
    const next = new URLSearchParams(search.toString());
    next.set("focus", letter);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  const baseline = groups[0];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="kicker">Comparing</span>
        {groups.map((group) => {
          const unpaired = baseline !== undefined && group.id !== baseline.id && (group.worldId !== baseline.worldId || group.baseSeed !== baseline.baseSeed);
          const pressed = focus === group.letter;
          return (
            <span key={group.id} className="inline-flex items-center gap-1.5">
              <button
                type="button"
                aria-pressed={pressed}
                onClick={() => setFocus(group.letter)}
                className={cn("inline-flex min-h-8 items-center gap-2 rounded-full border px-3 text-sm transition-colors duration-(--dur-2) pointer-coarse:min-h-11", pressed ? "border-primary bg-signal-wash font-semibold" : "border-border-strong hover:bg-accent")}
              >
                <span className="readout font-semibold">{group.letter}</span>
                {group.label}
              </button>
              {unpaired ? <span className="rounded-full bg-warning-wash px-2 py-0.5 text-xs text-warning-ink">unpaired</span> : null}
            </span>
          );
        })}
      </div>
      <p className="readout text-sm text-muted-foreground">
        {groups.length} runs · {agents} agents · {days} days
      </p>
    </div>
  );
}
