import { AppShell } from "@/components/layout/app-shell";
import { Skeleton } from "@/components/ui/skeleton";

/** Header skeleton, a 10-line contents skeleton and three section skeletons. */
export default function Loading() {
  return (
    <AppShell width="report" trail={[{ label: "Scenarios", href: "/" }, { label: "Report" }]}>
      <div className="flex flex-col gap-10" aria-busy>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-12 w-full max-w-2xl" />
          <Skeleton className="h-12 w-3/4 max-w-xl" />
          <Skeleton className="h-6 w-full max-w-prose" />
          <Skeleton className="h-4 w-80" />
        </div>
        <div className="grid gap-10 lg:grid-cols-[13.5rem_minmax(0,1fr)]">
          <div className="hidden flex-col gap-2 lg:flex">
            {Array.from({ length: 10 }, (_, i) => (
              <Skeleton key={i} className="h-5 w-full" />
            ))}
          </div>
          <div className="flex max-w-measure flex-col gap-12">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="flex flex-col gap-3">
                <Skeleton className="h-9 w-2/3" />
                {Array.from({ length: 4 }, (_, line) => (
                  <Skeleton key={line} className="h-5 w-full" />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
