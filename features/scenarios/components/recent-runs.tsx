import Link from "next/link";

import { StatusPill, pillForRunStatus } from "@/components/shared/status-pill";
import { formatDate, formatUsd } from "@/lib/utils/format";
import { runLetters } from "@/lib/utils/run-letters";
import { runHref } from "@/lib/utils/routes";

import type { ScenarioHubDto } from "../queries";

const RECENT = 3;

/** Hairline-separated rows (rules, not boxes, UI §3.5). */
export function RecentRuns({ groups }: Readonly<{ groups: ScenarioHubDto["runGroups"] }>) {
  const letters = runLetters(groups);
  const recent = groups.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, RECENT);
  if (recent.length === 0) return null;
  return (
    <section aria-labelledby="recent-runs-heading" className="flex flex-col gap-3">
      <h2 id="recent-runs-heading" className="kicker">
        Recent runs
      </h2>
      <ul className="divide-y divide-border border-y border-border">
        {recent.map((group) => (
          <li
            key={group.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 pointer-coarse:py-4"
          >
            <span className="font-semibold">
              Run {letters.get(group.id)} · “{group.label}”
            </span>
            <StatusPill status={pillForRunStatus(group.status)} />
            <span className="readout text-sm text-muted-foreground">
              {group.replicas}× · {formatUsd(group.costUsd)} · {formatDate(group.createdAt)}
            </span>
            <Link
              href={runHref(group.id)}
              className="ml-auto inline-flex min-h-6 items-center text-sm underline-offset-4 hover:underline pointer-coarse:min-h-11"
            >
              Open<span className="sr-only"> run {letters.get(group.id)}</span> →
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
