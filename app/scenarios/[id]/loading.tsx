import { AppShell } from "@/components/layout/app-shell";
import { PageHeaderSkeleton } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";

/** First load only: header, tab strip and rows (refetches keep the previous render). */
export default function Loading() {
  return (
    <AppShell trail={[{ label: "Scenarios", href: "/" }, { label: "…" }]}>
      <div aria-busy className="flex flex-col gap-stack">
        <PageHeaderSkeleton />
        <Skeleton aria-hidden className="h-11 w-full" />
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} aria-hidden className="h-10 w-full" />
        ))}
      </div>
    </AppShell>
  );
}
