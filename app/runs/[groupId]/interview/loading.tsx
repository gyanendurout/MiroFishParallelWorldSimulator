import { AppShell } from "@/components/layout/app-shell";
import { PageHeaderSkeleton } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";

/** First load only: header, mode tabs, then the picker and the pane. */
export default function Loading() {
  return (
    <AppShell width="wide" trail={[{ label: "Scenarios", href: "/" }, { label: "…" }, { label: "Interviews" }]}>
      <div aria-busy className="flex flex-col gap-stack">
        <PageHeaderSkeleton />
        <Skeleton aria-hidden className="h-11 w-full" />
        <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <Skeleton aria-hidden className="h-96 w-full" />
          <Skeleton aria-hidden className="h-96 w-full" />
        </div>
      </div>
    </AppShell>
  );
}
