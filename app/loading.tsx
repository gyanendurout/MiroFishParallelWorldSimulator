import { AppShell } from "@/components/layout/app-shell";
import { PageHeaderSkeleton } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";

const CARD_SKELETONS = 3;

/** UI §6.1 first load: the header skeleton and three cards (kicker 30%, title 90% / 60%, meta 40%). */
export default function Loading() {
  return (
    <AppShell trail={[]}>
      <div aria-busy className="flex flex-col gap-stack">
        <span className="sr-only" role="status">
          Loading scenarios…
        </span>
        <PageHeaderSkeleton />
        <div aria-hidden className="grid gap-6 md:grid-cols-2 xl:grid-cols-3 xl:gap-8">
          {Array.from({ length: CARD_SKELETONS }, (_, index) => (
            <div
              key={index}
              className="flex flex-col gap-3 rounded-lg border border-border bg-card px-6 pt-5 pb-6 first:md:col-span-2"
            >
              <Skeleton className="h-4 w-[30%]" />
              <Skeleton className="h-7 w-[90%]" />
              <Skeleton className="h-7 w-[60%]" />
              <Skeleton className="mt-4 h-4 w-[40%]" />
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
