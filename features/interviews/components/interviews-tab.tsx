import Link from "next/link";

import { EmptyState } from "@/components/shared/empty-state";
import { StatusPill, pillForPanelStatus, type PanelStatusValue } from "@/components/shared/status-pill";
import { buttonVariants } from "@/components/ui/button-variants";
import { formatDate } from "@/lib/utils/format";

export type InterviewRow = Readonly<{
  id: string;
  kind: "chat" | "panel";
  title: string;
  status: PanelStatusValue;
  runGroupId: string;
  createdAt: string;
}>;

type InterviewsTabProps = Readonly<{
  interviews: readonly InterviewRow[];
  /** Newest completed run group: where "Interview agents" leads. */
  interviewGroupId: string | null;
}>;

/** UI §6.3 Interviews: chats and panels with a link to each run's interview page. */
export function InterviewsTab({ interviews, interviewGroupId }: InterviewsTabProps) {
  const start = interviewGroupId ? (
    <Link href={`/runs/${interviewGroupId}/interview`} className={buttonVariants({ variant: "primary" })}>
      Interview agents
    </Link>
  ) : undefined;
  if (interviews.length === 0) {
    return (
      <EmptyState
        title="Ask one agent why, or survey a panel."
        body={interviewGroupId ? "Interviews run against a finished run." : "Complete a run first; interviews run against a finished run."}
        action={start}
      />
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {start ? <div className="flex justify-end">{start}</div> : null}
      <ul className="divide-y divide-border border-y border-border">
        {interviews
          .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <span className="kicker w-14">{item.kind === "chat" ? "Chat" : "Panel"}</span>
              <Link
                href={`/runs/${item.runGroupId}/interview?${item.kind}=${item.id}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {item.title}
              </Link>
              <StatusPill status={pillForPanelStatus(item.status)} />
              <span className="readout ml-auto text-sm text-muted-foreground">{formatDate(item.createdAt)}</span>
            </li>
          ))}
      </ul>
    </div>
  );
}
