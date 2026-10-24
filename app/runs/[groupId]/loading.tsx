import { AppShell } from "@/components/layout/app-shell";
import { ObservatoryWindow } from "@/components/shared/observatory-window";
import { Skeleton } from "@/components/ui/skeleton";

/** Header skeleton, four tile skeletons and three post skeletons on the glass. */
export default function Loading() {
  return (
    <AppShell width="wide" trail={[{ label: "Scenarios", href: "/" }, { label: "Run" }]}>
      <ObservatoryWindow label="Simulated world (loading)" className="overflow-clip">
        <div className="flex flex-col gap-stack p-gutter md:p-6">
          <Skeleton className="h-24 w-full" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
          <div className="flex flex-col gap-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-32 w-full" />
            ))}
          </div>
        </div>
      </ObservatoryWindow>
    </AppShell>
  );
}
