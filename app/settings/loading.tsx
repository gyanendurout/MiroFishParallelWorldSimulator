import { AppShell } from "@/components/layout/app-shell";
import { PageHeaderSkeleton } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";

const CARD_SKELETONS = 6;
const ROWS_PER_CARD = 3;

/** UI §6.7 first load: the header skeleton and six card skeletons; health rows read "Checking…". */
export default function Loading() {
  return (
    <AppShell trail={[{ label: "Scenarios", href: "/" }, { label: "Settings" }]}>
      <div aria-busy className="flex flex-col gap-stack">
        <span className="sr-only" role="status">
          Checking…
        </span>
        <PageHeaderSkeleton />
        <div aria-hidden className="grid gap-6 md:grid-cols-2">
          {Array.from({ length: CARD_SKELETONS }, (_, card) => (
            <div key={card} className="flex flex-col gap-4 rounded-lg border border-border bg-card px-6 pt-5 pb-6">
              <Skeleton className="h-4 w-[30%]" />
              {Array.from({ length: ROWS_PER_CARD }, (_, row) => (
                <div key={row} className="flex flex-col gap-1.5">
                  <Skeleton className="h-4 w-[35%]" />
                  <Skeleton className="h-3 w-[55%]" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
